/**
 * Settings check for production (NODE_ENV=production).
 *
 * Problems that would put money or personal data at risk stop the server from starting, with a message
 * that says what to set. Missing optional services (SMS, invoices, email) only produce a warning.
 * Outside production nothing is checked, so development and tests keep working with the demo values.
 */
const PLACEHOLDER = /change-?me|^demo|demo-|example|^secret$|^unret$|^dev$|^test$|^password$/i;

export function isProduction(env: NodeJS.ProcessEnv = process.env) {
  return env.NODE_ENV === 'production';
}

/** Secret used to sign links and codes (files, unsubscribe links, documents, phone codes). Never a built-in value in production. */
export function signingSecret(env: NodeJS.ProcessEnv = process.env): string {
  const s = env.FILE_SIGNING_SECRET || env.JWT_ACCESS_SECRET;
  if (s) return s;
  if (isProduction(env)) throw new Error('FILE_SIGNING_SECRET is not set');
  return 'unret';
}

export function productionProblems(env: NodeJS.ProcessEnv = process.env): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isProduction(env)) return { errors, warnings };

  // Secrets: set, long, random-looking, and different from each other.
  const secrets = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'FILE_SIGNING_SECRET'] as const;
  for (const name of secrets) {
    const v = env[name];
    if (!v) errors.push(`${name} is not set. Use a random value of at least 32 characters (e.g. \`openssl rand -hex 32\`).`);
    else if (v.length < 32) errors.push(`${name} is too short (${v.length} characters). Use at least 32 random characters.`);
    else if (PLACEHOLDER.test(v)) errors.push(`${name} still looks like an example value. Use a random value (e.g. \`openssl rand -hex 32\`).`);
  }
  const values = secrets.map((n) => env[n]).filter(Boolean);
  if (new Set(values).size !== values.length) errors.push('JWT_ACCESS_SECRET, JWT_REFRESH_SECRET and FILE_SIGNING_SECRET must all be different.');

  const key = env.DATA_ENCRYPTION_KEY;
  if (!key) errors.push('DATA_ENCRYPTION_KEY is not set. It protects IBANs; generate it once with `openssl rand -hex 32` and never change it.');
  else {
    const bytes = /^[0-9a-f]{64}$/i.test(key) ? Buffer.from(key, 'hex') : Buffer.from(key, 'base64');
    if (bytes.length !== 32) errors.push('DATA_ENCRYPTION_KEY must be 32 bytes: 64 hex characters (e.g. `openssl rand -hex 32`).');
  }

  // Payments: the simulator lets anyone mark a job as paid, so it is refused unless explicitly allowed for a demo site.
  const provider = env.PAYMENT_PROVIDER;
  const allowSimulated = env.ALLOW_SIMULATED_PAYMENTS === 'yes';
  if (!provider) errors.push('PAYMENT_PROVIDER is not set. Use PAYMENT_PROVIDER=none (customers pay professionals directly) or stripe with STRIPE_SECRET_KEY (see docs/payments.md).');
  else if (provider === 'none') { /* free launch: no money goes through UNRET, nothing to check */ }
  else if (provider === 'mock' && !allowSimulated) {
    errors.push('PAYMENT_PROVIDER=mock simulates payments: anyone could mark a job as paid. Use stripe, or set ALLOW_SIMULATED_PAYMENTS=yes only for a demo site with no real customers.');
  } else if (provider === 'mock') warnings.push('Payments are SIMULATED (ALLOW_SIMULATED_PAYMENTS=yes). Never use this with real customers.');
  if (provider === 'stripe') {
    if (!env.STRIPE_SECRET_KEY) errors.push('PAYMENT_PROVIDER=stripe needs STRIPE_SECRET_KEY.');
    else if (env.STRIPE_SECRET_KEY.startsWith('sk_test_')) warnings.push('STRIPE_SECRET_KEY is a test key: no real money is collected.');
    if (!env.STRIPE_WEBHOOK_SECRET) warnings.push('STRIPE_WEBHOOK_SECRET is not set: payments are confirmed more slowly (see docs/payments.md).');
  }

  // Addresses: links in emails and the allowed website must not point to this computer.
  const web = env.PUBLIC_WEB_URL || (env.WEB_ORIGIN ?? '').split(',')[0];
  if (!env.WEB_ORIGIN) errors.push('WEB_ORIGIN is not set (the website address, e.g. https://unret.ro).');
  if (!web || /localhost|127\.0\.0\.1/.test(web)) errors.push('PUBLIC_WEB_URL (or WEB_ORIGIN) must be the public website address, not localhost: it is used in email links.');
  if (!env.PUBLIC_API_URL || /localhost|127\.0\.0\.1/.test(env.PUBLIC_API_URL)) errors.push('PUBLIC_API_URL must be the public API address (e.g. https://api.unret.ro): it is used in document links.');

  // Files and several servers.
  if (env.STORAGE_DRIVER === 's3') {
    if (!env.S3_BUCKET) errors.push('STORAGE_DRIVER=s3 needs S3_BUCKET (and S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY, plus S3_ENDPOINT for non-Amazon storage).');
  } else warnings.push(`Uploaded files are stored on this server's disk (${env.STORAGE_DIR || './uploads'}). Back that folder up, and use STORAGE_DRIVER=s3 before running more than one API server.`);
  if (!env.REDIS_URL) warnings.push('REDIS_URL is not set: request limits, live updates and scheduled jobs work for one API server only, and emails are sent without a retry queue.');

  // Optional services: the app works without them, but the team should know.
  if (!env.SMTP_HOST) warnings.push('SMTP_HOST is not set: emails are only written to the log, nobody receives them (see docs/email.md).');
  if (!env.SMS_PROVIDER || env.SMS_PROVIDER === 'log') warnings.push('SMS_PROVIDER is not set: phone numbers are not confirmed and SMS are only written to the log.');

  return { errors, warnings };
}

/** Stops the server in production when a setting would put money or personal data at risk. */
export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env, log: { warn: (m: string) => void } = console) {
  const { errors, warnings } = productionProblems(env);
  for (const w of warnings) log.warn(`Production settings: ${w}`);
  if (errors.length) {
    throw new Error(`UNRET will not start in production until these settings are fixed:\n- ${errors.join('\n- ')}`);
  }
}
