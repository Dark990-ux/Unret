/**
 * Copies the files uploaded so far from this server's disk (STORAGE_DIR) to the S3 bucket, with their names
 * and types. Run it once when switching to STORAGE_DRIVER=s3 (with the S3_* settings in .env):
 *
 *   pnpm files:to-s3
 *
 * Safe to run again: files already in the bucket are copied again, nothing is deleted from the disk.
 */
try { process.loadEnvFile('.env'); } catch { /* settings come from the environment */ }
import { promises as fs } from 'fs';
import * as path from 'path';
import { DiskBlobStore, S3BlobStore } from '../src/modules/files/blob-store';

async function* walk(dir: string): AsyncGenerator<string> {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else if (!e.name.endsWith('.meta')) yield full;
  }
}

async function main() {
  const dir = path.resolve(process.env.STORAGE_DIR ?? './uploads');
  const disk = new DiskBlobStore(dir);
  const s3 = S3BlobStore.fromEnv();
  let n = 0;
  for await (const full of walk(dir)) {
    const key = path.relative(dir, full).split(path.sep).join('/');
    const f = await disk.read(key).catch(() => null);
    if (!f) { console.warn(`skipped (no details file): ${key}`); continue; }
    await s3.write(key, f.data, { mime: f.mime, name: f.name });
    if (++n % 50 === 0) console.log(`${n} files copied…`);
  }
  console.log(`Done: ${n} files copied to ${process.env.S3_BUCKET}.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
