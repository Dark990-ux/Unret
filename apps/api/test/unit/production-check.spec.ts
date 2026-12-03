import { assertProductionConfig, productionProblems, signingSecret } from '../../src/common/production-check';

const hex = (c: string) => c.repeat(64);
const good: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  JWT_ACCESS_SECRET: hex('a'),
  JWT_REFRESH_SECRET: hex('b'),
  FILE_SIGNING_SECRET: hex('c'),
  DATA_ENCRYPTION_KEY: hex('d'),
  PAYMENT_PROVIDER: 'stripe',
  STRIPE_SECRET_KEY: 'sk_live_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_x',
  WEB_ORIGIN: 'https://unret.ro',
  PUBLIC_API_URL: 'https://api.unret.ro',
  SMTP_HOST: 'smtp.example.net',
  SMS_PROVIDER: 'smsapi',
  INVOICING_PROVIDER: 'smartbill',
  STORAGE_DRIVER: 's3',
  S3_BUCKET: 'unret-files',
  REDIS_URL: 'redis://cache:6379',
};
const quiet = { warn: () => undefined };

describe('production settings check', () => {
  it('accepts a complete production setup without warnings', () => {
    expect(productionProblems(good)).toEqual({ errors: [], warnings: [] });
    expect(() => assertProductionConfig(good, quiet)).not.toThrow();
  });

  it('checks nothing outside production', () => {
    expect(productionProblems({ NODE_ENV: 'development' })).toEqual({ errors: [], warnings: [] });
    expect(signingSecret({ NODE_ENV: 'test' })).toBe('unret');
  });

  it('refuses simulated or missing payments', () => {
    expect(productionProblems({ ...good, PAYMENT_PROVIDER: 'mock' }).errors.join()).toMatch(/simulates payments/);
    expect(productionProblems({ ...good, PAYMENT_PROVIDER: undefined }).errors.join()).toMatch(/PAYMENT_PROVIDER is not set/);
    const demo = productionProblems({ ...good, PAYMENT_PROVIDER: 'mock', ALLOW_SIMULATED_PAYMENTS: 'yes' });
    expect(demo.errors).toEqual([]);
    expect(demo.warnings.join()).toMatch(/SIMULATED/);
  });

  it('refuses missing, short, example or repeated secrets', () => {
    expect(productionProblems({ ...good, FILE_SIGNING_SECRET: undefined }).errors.join()).toMatch(/FILE_SIGNING_SECRET is not set/);
    expect(productionProblems({ ...good, JWT_ACCESS_SECRET: 'short' }).errors.join()).toMatch(/too short/);
    expect(productionProblems({ ...good, JWT_REFRESH_SECRET: 'demo-refresh-secret-change-me-0123456789' }).errors.join()).toMatch(/example value/);
    expect(productionProblems({ ...good, JWT_REFRESH_SECRET: good.JWT_ACCESS_SECRET }).errors.join()).toMatch(/must all be different/);
    expect(productionProblems({ ...good, DATA_ENCRYPTION_KEY: undefined }).errors.join()).toMatch(/DATA_ENCRYPTION_KEY is not set/);
    expect(productionProblems({ ...good, DATA_ENCRYPTION_KEY: 'abc' }).errors.join()).toMatch(/32 bytes/);
    expect(() => signingSecret({ NODE_ENV: 'production' })).toThrow();
  });

  it('refuses localhost addresses and warns about missing optional services', () => {
    expect(productionProblems({ ...good, WEB_ORIGIN: 'http://localhost:3000' }).errors.join()).toMatch(/not localhost/);
    expect(productionProblems({ ...good, PUBLIC_API_URL: undefined }).errors.join()).toMatch(/PUBLIC_API_URL/);
    const w = productionProblems({ ...good, SMTP_HOST: undefined, SMS_PROVIDER: undefined, INVOICING_PROVIDER: undefined }).warnings.join();
    expect(w).toMatch(/SMTP_HOST/);
    expect(w).toMatch(/SMS_PROVIDER/);
    expect(w).toMatch(/INVOICING_PROVIDER/);
  });

  it('files and several servers: S3 needs a bucket; disk storage and no Redis only warn', () => {
    expect(productionProblems({ ...good, S3_BUCKET: undefined }).errors.join()).toMatch(/S3_BUCKET/);
    const w = productionProblems({ ...good, STORAGE_DRIVER: undefined, REDIS_URL: undefined });
    expect(w.errors).toEqual([]);
    expect(w.warnings.join()).toMatch(/server's disk[\s\S]*REDIS_URL/);
  });

  it('stops startup with a readable list of what to fix', () => {
    expect(() => assertProductionConfig({ NODE_ENV: 'production' }, quiet)).toThrow(/will not start in production[\s\S]*DATA_ENCRYPTION_KEY[\s\S]*PAYMENT_PROVIDER/);
  });
});
