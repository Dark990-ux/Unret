import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import * as path from 'path';
import sharp from 'sharp';
import { BlobStore, blobStoreFromEnv } from './blob-store';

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
/** A PDF must really be a PDF (a page renamed to .pdf could otherwise be stored and served). */
export function looksLikePdf(b: Buffer): boolean {
  return b.length >= 5 && b.toString('ascii', 0, 5) === '%PDF-';
}
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Photos are re-encoded before they are stored: this removes hidden metadata (GPS location, phone model, date)
 * that phone cameras put in photos, turns them the right way up, and caps very large ones at 2560 px.
 * Profile and portfolio photos are public, so a photo must never reveal where it was taken (often a customer's home).
 */
async function cleanImage(buffer: Buffer, mime: string): Promise<Buffer> {
  // SVG logos can carry scripts and links to other sites: they are turned into a plain PNG picture.
  if (mime === 'image/svg+xml') {
    try {
      return await sharp(buffer, { failOn: 'error' }).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    } catch {
      throw new BadRequestException('This image could not be read. Please try another file.');
    }
  }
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
 * Uploaded files: on this server's disk (default) or in S3-compatible cloud storage (STORAGE_DRIVER=s3), which
 * every API server shares. Every download URL is signed and time-limited; personal documents are never public.
 */
@Injectable()
export class StorageService {
  private blobs: BlobStore;
  private secret: string;
  private baseUrl: string;

  constructor(config: ConfigService) {
    this.blobs = blobStoreFromEnv(path.resolve(config.get('STORAGE_DIR') ?? './uploads'));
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
    if (mime === 'application/pdf' && !looksLikePdf(file.buffer)) throw new BadRequestException('This file is not a PDF');
    // Stored SVGs become PNGs, so the name and type follow.
    const svg = mime === 'image/svg+xml';
    const storedMime = svg ? 'image/png' : mime;
    const name = svg ? file.originalname.replace(/\.svg$/i, '') + '.png' : file.originalname;
    const ext = svg ? '.png' : path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 6);
    const key = `${purpose}/${ownerId}/${randomUUID()}${ext}`;
    await this.blobs.write(key, await cleanImage(file.buffer, mime), { mime: storedMime, name });
    return { key, name, mime: storedMime };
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
    this.checkKey(key);
    return this.blobs.read(key);
  }

  /** Reads a file uploaded by `ownerId` for `purpose` (server-side use only, e.g. analysing a request photo). */
  async readOwned(key: string, ownerId: string, purpose: FilePurpose) {
    this.assertOwned(key, ownerId, purpose);
    try {
      return await this.blobs.read(key);
    } catch (e) {
      if (e instanceof NotFoundException) throw new NotFoundException('File not found');
      throw e;
    }
  }

  /** Copies a stored file under another purpose (e.g. a job photo that becomes a public portfolio photo). */
  async copy(key: string, ownerId: string, purpose: FilePurpose) {
    this.checkKey(key);
    const newKey = `${purpose}/${ownerId}/${randomUUID()}${path.extname(key)}`;
    await this.blobs.copy(key, newKey);
    return newKey;
  }

  async remove(key: string) {
    this.checkKey(key);
    await this.blobs.remove(key);
  }

  private sign(key: string, exp: number) {
    return createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('base64url');
  }

  /** Keys look like purpose/owner/file: nothing that could reach outside the storage. */
  private checkKey(key: string) {
    if (!key || key.includes('..') || key.startsWith('/') || key.includes('\\')) throw new BadRequestException('Invalid key');
  }
}
