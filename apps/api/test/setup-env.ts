import { readFileSync } from 'fs';
import { parseEnv } from 'util';

/**
 * Runs before every test file. Integration tests start the real API in memory against the
 * test database (TEST_DATABASE_URL, else DATABASE_URL), migrated and seeded first: see test/README.md.
 */
// Tests create many accounts, requests and notifications: keep them in a separate database (pnpm db:test).
if (!process.env.TEST_DATABASE_URL) {
  try { process.env.TEST_DATABASE_URL = (parseEnv(readFileSync('.env', 'utf8')) as Record<string, string | undefined>).TEST_DATABASE_URL; } catch { /* no .env */ }
}
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.THROTTLE_DISABLED = 'true';
process.env.SCHEDULER_ENABLED = 'false';
process.env.PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER || 'mock';
// Phone confirmation is tested on its own (phone.spec.ts switches it on); other tests skip it.
process.env.PHONE_VERIFICATION = 'off';
// Email confirmation is tested on its own (email-verification.spec.ts switches it on); other tests skip it.
process.env.EMAIL_VERIFICATION = 'off';
// Emails and push notifications are not sent during tests.
process.env.SMTP_HOST = '';
process.env.EXPO_PUSH_URL = 'http://127.0.0.1:9/disabled';
for (const [k, v] of Object.entries({ JWT_ACCESS_SECRET: 'test-access', JWT_REFRESH_SECRET: 'test-refresh', FILE_SIGNING_SECRET: 'test-files', STORAGE_DIR: '/tmp/unret-test-uploads' }))
  if (!process.env[k]) process.env[k] = v;
