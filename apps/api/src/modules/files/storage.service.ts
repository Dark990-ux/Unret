import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import sharp from 'sharp';

export type FilePurpose = 'avatar' | 'portfolio' | 'request' | 'message' | 'verification' | 'logo' | 'support' | 'job' | 'voice';

const ALLOWED_MIME: Record<FilePurpose, string[]> = {
  avatar: ['image/jpeg', 'image/png', 'image/webp'],
  logo: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'],
  portfolio: ['image/jpeg', 'image/png', 'image/webp'],
  request: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  message: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  verification: ['image/jpeg', 'image/png', 'application/pdf'],
  support: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  /** Before/after photos taken by the professional during a job */
  job: ['image/jpeg', 'image/png', 'image/webp'],
  /** Voice messages recorded in the chat (browsers record webm/ogg or mp4, phones record m4a) */
  voice: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg'],
};

/** Checks that an audio upload really is audio (by its first bytes), whatever the browser says it is. */
export function looksLikeAudio(b: Buffer): boolean {
  if (b.length < 12) return false;
  if (b.readUInt32BE(0) === 0x1a45dfa3) return true; // WebM / Matroska
  if (b.toString('ascii', 0, 4) === 'OggS') return true;
  if (b.toString('ascii', 4, 8) === 'ftyp') return true; // MP4 / M4A
  if (b.toString('ascii', 0, 3) === 'ID3') return true; // MP3 with tags
  return b[0] === 0xff && (b[1] & 0xe0) === 0xe0; // MP3 / AAC frame
}
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Photos are re-encoded before they are stored: this removes hidden metadata (GPS location, phone model, date)
 * that phone cameras put in photos, turns them the right way up, and caps very large ones at 2560 px.
 * Profile and portfolio photos are public, so a photo must never reveal where it was taken (often a customer's home).
 */
async function cleanImage(buffer: Buffer, mime: string): Promise<Buffer> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return buffer;
  try {
    const img = sharp(buffer, { failOn: 'error' }).rotate().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true });
    if (mime === 'image/png') return await img.png().toBuffer();
    if (mime === 'image/webp') return await img.webp({ quality: 88 }).toBuffer();
    return await img.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  } catch {
    throw new BadRequestException('This image could not be read. Please try another photo.');
  }
}

/** Files that may be shown to anyone (still served via signed URLs, with a long TTL). */
const PUBLIC_PURPOSES: FilePurpose[] = ['avatar', 'logo', 'portfolio'];

/**
 * S3-compatible storage abstraction. The local-disk driver is used in development;
 * in production replace `put`/`read` with an S3 client and return presigned URLs.
 * Every download URL is signed and time-limited; personal documents are never public.
 */
@Injectable()
export class StorageService {
  private dir: string;
  private secret: string;
  private baseUrl: string;

  constructor(config: ConfigService) {
    this.dir = path.resolve(config.get('STORAGE_DIR') ?? './uploads');
    this.secret = config.getOrThrow('FILE_SIGNING_SECRET');
    this.baseUrl = config.get('PUBLIC_API_URL') ?? 'http://localhost:4000';
  }

  async put(ownerId: string, purpose: FilePurpose, file: { buffer: Buffer; mimetype: string; originalname: string; size: number }) {
    if (!ALLOWED_MIME[purpose]) throw new BadRequestException('Unknown upload purpose');
    // Browsers send e.g. "audio/webm;codecs=opus": only the type itself matters.
    const mime = (file.mimetype ?? '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME[purpose].includes(mime)) throw new BadRequestException(`File type ${mime} not allowed`);
    if (file.size > MAX_BYTES) throw new BadRequestException('File too large (max 10 MB)');
    if (purpose === 'voice' && !looksLikeAudio(file.buffer)) throw new BadRequestException('This is not an audio recording');
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 6);
    const key = `${purpose}/${ownerId}/${randomUUID()}${ext}`;
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, await cleanImage(file.buffer, mime));
    await fs.writeFile(full + '.meta', JSON.stringify({ mime, name: file.originalname }));
    return { key, name: file.originalname, mime };
  }

  /** Ensures a key was uploaded by `ownerId` for the expected purpose before attaching it to a record. */
  assertOwned(key: string, ownerId: string, purpose: FilePurpose) {
    const [p, owner] = key.split('/');
    if (p !== purpose || owner !== ownerId || key.includes('..')) {
      throw new BadRequestException('Invalid file reference');
    }
  }

  signedUrl(key: string | null | undefined, ttlSeconds?: number): string | null {
    if (!key) return null;
    const purpose = key.split('/')[0] as FilePurpose;
    const ttl = ttlSeconds ?? (PUBLIC_PURPOSES.includes(purpose) ? 7 * 24 * 3600 : 10 * 60);
    // Round expiry so URLs are cache-friendly for public assets.
    const exp = Math.ceil((Date.now() / 1000 + ttl) / 600) * 600;
    const sig = this.sign(key, exp);
    return `${this.baseUrl}/api/v1/files/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}`;
  }

  async read(key: string, exp: number, sig: string) {
    if (!exp || exp < Date.now() / 1000) throw new NotFoundException('Link expired');
    const expected = Buffer.from(this.sign(key, exp));
    const given = Buffer.from(sig ?? '');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new NotFoundException();
    const full = this.resolve(key);
    try {
      const [data, meta] = await Promise.all([fs.readFile(full), fs.readFile(full + '.meta', 'utf8')]);
      return { data, ...(JSON.parse(meta) as { mime: string; name: string }) };
    } catch {
      throw new NotFoundException();
    }
  }

  /** Reads a file uploaded by `ownerId` for `purpose` (server-side use only, e.g. analysing a request photo). */
  async readOwned(key: string, ownerId: string, purpose: FilePurpose) {
    this.assertOwned(key, ownerId, purpose);
    const full = this.resolve(key);
    try {
      const [data, meta] = await Promise.all([fs.readFile(full), fs.readFile(full + '.meta', 'utf8')]);
      return { data, ...(JSON.parse(meta) as { mime: string; name: string }) };
    } catch {
      throw new NotFoundException('File not found');
    }
  }

  /** Copies a stored file under another purpose (e.g. a job photo that becomes a public portfolio photo). */
  async copy(key: string, ownerId: string, purpose: FilePurpose) {
    if (key.includes('..')) throw new BadRequestException('Invalid file reference');
    const src = this.resolve(key);
    const newKey = `${purpose}/${ownerId}/${randomUUID()}${path.extname(key)}`;
    const dst = this.resolve(newKey);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(src, dst);
    await fs.copyFile(src + '.meta', dst + '.meta');
    return newKey;
  }

  async remove(key: string) {
    await fs.rm(this.resolve(key), { force: true });
    await fs.rm(this.resolve(key) + '.meta', { force: true });
  }

  private sign(key: string, exp: number) {
    return createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('base64url');
  }

  private resolve(key: string) {
    const full = path.resolve(this.dir, key);
    if (!full.startsWith(this.dir + path.sep)) throw new BadRequestException('Invalid key');
    return full;
  }
}
