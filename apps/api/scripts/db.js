/**
 * Development database helpers (never on a production database):
 *
 *   pnpm db:test         creates or resets the separate test database (TEST_DATABASE_URL), with demo data
 *   pnpm db:reset-demo   empties the development database (DATABASE_URL) and its uploads folder, then fills it
 *                        with fresh demo data only
 *
 * Both delete everything in that database.
 */
const { spawnSync } = require('child_process');
try { process.loadEnvFile('.env'); } catch { /* settings come from the environment */ }

const what = process.argv[2];
if (process.env.NODE_ENV === 'production') { console.error('Refused: NODE_ENV=production. These commands delete everything in the database.'); process.exit(1); }
const url = what === 'test' ? process.env.TEST_DATABASE_URL : what === 'reset-demo' ? process.env.DATABASE_URL : null;
if (!what || !['test', 'reset-demo'].includes(what)) { console.error('Use: node scripts/db.js test | reset-demo'); process.exit(1); }
if (!url) { console.error(what === 'test' ? 'Set TEST_DATABASE_URL in .env (e.g. the same as DATABASE_URL with the database name unret_test).' : 'DATABASE_URL is not set.'); process.exit(1); }
if (what === 'test' && url === process.env.DATABASE_URL) { console.error('TEST_DATABASE_URL must be a different database from DATABASE_URL.'); process.exit(1); }
if (/@(?!localhost|127\.0\.0\.1|postgres[:/]|db[:/])/.test(url) && process.env.CONFIRM_REMOTE !== 'yes') {
  console.error(`Refused: ${url.replace(/:[^:@/]+@/, ':***@')} is not on this computer. Set CONFIRM_REMOTE=yes if you are sure.`); process.exit(1);
}
// `migrate reset` creates the database if needed, applies all migrations and runs the seed (demo data).
const r = spawnSync('npx', ['prisma', 'migrate', 'reset', '--force', '--skip-generate'], { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url, SEED_DEMO: 'yes' }, shell: process.platform === 'win32' });
// Files uploaded for the deleted records (disk storage only).
if (r.status === 0 && what === 'reset-demo' && process.env.STORAGE_DRIVER !== 's3') {
  const dir = require('path').resolve(process.env.STORAGE_DIR || './uploads');
  require('fs').rmSync(dir, { recursive: true, force: true });
  console.log(`Emptied ${dir}.`);
}
process.exit(r.status ?? 1);
