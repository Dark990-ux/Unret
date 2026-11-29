/**
 * Runs before every test file. Integration tests start the real API in memory against the
 * database in DATABASE_URL (migrated and seeded first: see test/README.md).
 */
process.env.NODE_ENV = 'test';
process.env.THROTTLE_DISABLED = 'true';
process.env.SCHEDULER_ENABLED = 'false';
process.env.PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER || 'mock';
// Emails and push notifications are not sent during tests.
process.env.SMTP_HOST = '';
process.env.EXPO_PUSH_URL = 'http://127.0.0.1:9/disabled';
for (const [k, v] of Object.entries({ JWT_ACCESS_SECRET: 'test-access', JWT_REFRESH_SECRET: 'test-refresh', FILE_SIGNING_SECRET: 'test-files', STORAGE_DIR: '/tmp/unret-test-uploads' }))
  if (!process.env[k]) process.env[k] = v;
