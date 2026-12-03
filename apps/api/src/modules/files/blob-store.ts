import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { NotFoundException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';

export interface BlobMeta { mime: string; name: string }

/** Where uploaded files are kept. The API still serves every file itself, through signed, time-limited links. */
export interface BlobStore {
  write(key: string, data: Buffer, meta: BlobMeta): Promise<void>;
  /** Throws NotFoundException when the file does not exist. */
  read(key: string): Promise<{ data: Buffer } & BlobMeta>;
  copy(from: string, to: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Files on this server's disk (STORAGE_DIR). Fine for one server; back the folder up. */
export class DiskBlobStore implements BlobStore {
  constructor(private dir: string) {}

  private resolve(key: string) {
    const full = path.resolve(this.dir, key);
    if (!full.startsWith(this.dir + path.sep)) throw new NotFoundException();
    return full;
  }

  async write(key: string, data: Buffer, meta: BlobMeta) {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
    await fs.writeFile(full + '.meta', JSON.stringify(meta));
  }

  async read(key: string) {
    const full = this.resolve(key);
    try {
      const [data, meta] = await Promise.all([fs.readFile(full), fs.readFile(full + '.meta', 'utf8')]);
      return { data, ...(JSON.parse(meta) as BlobMeta) };
    } catch {
      throw new NotFoundException();
    }
  }

  async copy(from: string, to: string) {
    const src = this.resolve(from);
    const dst = this.resolve(to);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(src, dst);
    await fs.copyFile(src + '.meta', dst + '.meta');
  }

  async remove(key: string) {
    await fs.rm(this.resolve(key), { force: true });
    await fs.rm(this.resolve(key) + '.meta', { force: true });
  }
}

/**
 * Files in S3-compatible cloud storage (Amazon S3, Cloudflare R2, Backblaze B2, DigitalOcean Spaces, MinIO…),
 * shared by every API server. The bucket stays private: people get files only through the API's signed links.
 */
export class S3BlobStore implements BlobStore {
  constructor(private s3: Pick<S3Client, 'send'>, private bucket: string) {}

  static fromEnv(env: NodeJS.ProcessEnv = process.env) {
    if (!env.S3_BUCKET) throw new Error('STORAGE_DRIVER=s3 needs S3_BUCKET');
    const client = new S3Client({
      region: env.S3_REGION || 'auto',
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
      ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY ? { credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } } : {}),
    });
    return new S3BlobStore(client, env.S3_BUCKET);
  }

  async write(key: string, data: Buffer, meta: BlobMeta) {
    await this.s3.send(new PutObjectCommand({
      Bucket: this.bucket, Key: key, Body: data, ContentType: meta.mime,
      Metadata: { name: encodeURIComponent(meta.name) }, // header values must be plain ASCII
    }));
  }

  async read(key: string) {
    try {
      const r = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const data = Buffer.from(await r.Body!.transformToByteArray());
      return { data, mime: r.ContentType ?? 'application/octet-stream', name: decodeURIComponent(r.Metadata?.name ?? path.basename(key)) };
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (name === 'NoSuchKey' || name === 'NotFound') throw new NotFoundException();
      throw e;
    }
  }

  async copy(from: string, to: string) {
    await this.s3.send(new CopyObjectCommand({ Bucket: this.bucket, Key: to, CopySource: `${this.bucket}/${encodeURIComponent(from).replace(/%2F/g, '/')}`, MetadataDirective: 'COPY' }));
  }

  async remove(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

export function blobStoreFromEnv(dir: string, env: NodeJS.ProcessEnv = process.env): BlobStore {
  return env.STORAGE_DRIVER === 's3' ? S3BlobStore.fromEnv(env) : new DiskBlobStore(dir);
}
