import { createHash, randomUUID } from 'crypto';
import { emailCheckOn } from '../../src/modules/auth/email-rules';
import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** New accounts confirm their email address through a link before posting requests, booking or sending offers. */
let api: Api;
let pro: Awaited<ReturnType<typeof newProfessional>>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const run = randomUUID();

beforeAll(async () => {
  api = await startApi();
  pro = await newProfessional(api, 'Email Check Pro');
  process.env.EMAIL_VERIFICATION = 'on';
});
afterAll(async () => {
  process.env.EMAIL_VERIFICATION = 'off';
  await api.close();
});

/** The link of the latest email (the earlier one is moved back in time, as if a minute had passed). */
async function freshLink(userId: string, token: string) {
  await api.prisma.emailVerification.updateMany({ where: { userId }, data: { createdAt: new Date(Date.now() - 120_000) } });
  const r = await api.ok('/auth/email/send', { token, body: {} });
  return new URL(r.devLink).searchParams.get('token')!;
}

const postRequest = (token: string) => api.call('/requests', { token, body: {
  categoryId: pro.categoryId, title: 'Fix a dripping tap', description: 'The bathroom tap drips all night long.', serviceMode: 'ON_SITE',
  city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true,
} });

it('a new account is asked to confirm its email before posting a request, and can after clicking the link', async () => {
  const c = await newCustomer(api, 'Unconfirmed Customer');
  expect(await api.ok('/auth/me', { token: c.token })).toMatchObject({ emailVerified: false, needsEmail: true });
  // The first link was sent at sign-up.
  expect(await api.prisma.emailVerification.count({ where: { userId: c.id } })).toBe(1);

  const blocked = await postRequest(c.token);
  expect(blocked.status).toBe(403);
  expect(blocked.data.code).toBe('EMAIL_VERIFICATION_REQUIRED');

  // Asking again straight away is refused (one email a minute).
  expect((await api.call('/auth/email/send', { token: c.token, body: {} })).status).toBe(429);

  const token = await freshLink(c.id, c.token);
  expect(await api.ok('/auth/email/verify', { body: { token } })).toMatchObject({ ok: true, already: false });
  expect(await api.ok('/auth/me', { token: c.token })).toMatchObject({ emailVerified: true, needsEmail: false });
  expect((await postRequest(c.token)).status).toBe(201);
  // Opening the link again is harmless.
  expect(await api.ok('/auth/email/verify', { body: { token } })).toMatchObject({ ok: true, already: true });
  // Nothing more to send.
  expect(await api.ok('/auth/email/send', { token: c.token, body: {} })).toMatchObject({ sent: false, verified: true });
});

it('wrong, expired and other-address links do nothing', async () => {
  const c = await newCustomer(api, 'Link Customer');
  expect((await api.call('/auth/email/verify', { body: { token: 'not-a-real-link' } })).status).toBe(400);

  await api.prisma.emailVerification.create({ data: { userId: c.id, email: c.email, tokenHash: sha(`expired-link-${run}`), expiresAt: new Date(Date.now() - 1000) } });
  expect((await api.call('/auth/email/verify', { body: { token: `expired-link-${run}` } })).status).toBe(400);

  await api.prisma.emailVerification.create({ data: { userId: c.id, email: 'old.address@test.unret.ro', tokenHash: sha(`old-address-link-${run}`), expiresAt: new Date(Date.now() + 3600e3) } });
  expect((await api.call('/auth/email/verify', { body: { token: `old-address-link-${run}` } })).status).toBe(400);

  expect((await api.ok('/auth/me', { token: c.token })).emailVerified).toBe(false);
});

it('notification emails only go to confirmed addresses', async () => {
  const c = await newCustomer(api, 'Inbox Customer');
  expect(await api.ok('/notifications/email/test', { token: c.token, body: {} })).toMatchObject({ sent: false, reason: 'not_confirmed' });
  await api.ok('/auth/email/verify', { body: { token: await freshLink(c.id, c.token) } });
  expect(await api.ok('/notifications/email/test', { token: c.token, body: {} })).toMatchObject({ sent: true });
});

it('resetting the password from an emailed link also confirms the address', async () => {
  const c = await newCustomer(api, 'Reset Customer');
  await api.prisma.passwordResetToken.create({ data: { userId: c.id, tokenHash: sha(`reset-link-${run}`), expiresAt: new Date(Date.now() + 3600e3) } });
  await api.ok('/auth/password/reset', { body: { token: `reset-link-${run}`, password: 'Brand-new-password-1' } });
  const token = await api.login(c.email, 'Brand-new-password-1');
  expect(await api.ok('/auth/me', { token })).toMatchObject({ emailVerified: true, needsEmail: false });
});

it('switched off with EMAIL_VERIFICATION=off, and in production while emails cannot be sent', () => {
  const env = { ...process.env };
  try {
    process.env.EMAIL_VERIFICATION = 'off';
    expect(emailCheckOn()).toBe(false);
    process.env.EMAIL_VERIFICATION = 'on';
    process.env.NODE_ENV = 'production';
    process.env.SMTP_HOST = '';
    expect(emailCheckOn()).toBe(false);
    process.env.SMTP_HOST = 'smtp.example.com';
    expect(emailCheckOn()).toBe(true);
  } finally {
    process.env.NODE_ENV = env.NODE_ENV;
    process.env.SMTP_HOST = env.SMTP_HOST;
    process.env.EMAIL_VERIFICATION = 'on';
  }
});

describe('changing the email address', () => {
  const wait = (userId: string) => api.prisma.emailVerification.updateMany({ where: { userId }, data: { createdAt: new Date(Date.now() - 120_000) } });

  it('needs the password, and the new address only takes over once its link is opened', async () => {
    const c = await newCustomer(api, 'Moving Customer');
    await wait(c.id);
    const fresh = `moved.${run}@test.unret.ro`;
    expect((await api.call('/auth/email/change', { token: c.token, body: { email: fresh, password: 'wrong-password-1' } })).status).toBe(400);
    expect((await api.call('/auth/email/change', { token: c.token, body: { email: c.email, password: c.password } })).status).toBe(400);
    const other = await newCustomer(api, 'Other Customer');
    expect((await api.call('/auth/email/change', { token: c.token, body: { email: other.email.toUpperCase(), password: c.password } })).status).toBe(409);

    const r = await api.ok('/auth/email/change', { token: c.token, body: { email: fresh.toUpperCase(), password: c.password } });
    expect(r).toMatchObject({ sent: true, email: fresh });
    // Still the old address until the link is opened.
    expect(await api.ok('/auth/me', { token: c.token })).toMatchObject({ email: c.email, pendingEmail: fresh });

    const link = new URL(r.devLink).searchParams.get('token')!;
    expect(await api.ok('/auth/email/verify', { body: { token: link } })).toMatchObject({ ok: true, changed: true, already: false });
    expect(await api.ok('/auth/me', { token: c.token })).toMatchObject({ email: fresh, emailVerified: true, needsEmail: false, pendingEmail: null });
    // Sign in with the new address; the old one no longer works.
    expect(await api.login(fresh, c.password)).toBeTruthy();
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password } })).status).toBe(401);
    expect(await api.ok('/auth/email/verify', { body: { token: link } })).toMatchObject({ already: true });
    expect(await api.prisma.auditLog.count({ where: { entityId: c.id, action: 'auth.email.changed' } })).toBe(1);
  });

  it('a newer request or a cancel stops the older link, and a taken address is refused when the link is opened', async () => {
    const c = await newCustomer(api, 'Undecided Customer');
    await wait(c.id);
    const a = await api.ok('/auth/email/change', { token: c.token, body: { email: `first.${run}@test.unret.ro`, password: c.password } });
    expect((await api.call('/auth/email/change', { token: c.token, body: { email: `second.${run}@test.unret.ro`, password: c.password } })).status).toBe(429);
    await wait(c.id);
    const b = await api.ok('/auth/email/change', { token: c.token, body: { email: `second.${run}@test.unret.ro`, password: c.password } });
    expect((await api.call('/auth/email/verify', { body: { token: new URL(a.devLink).searchParams.get('token') } })).status).toBe(400);

    await api.ok('/auth/email/change', { token: c.token, method: 'DELETE' });
    expect((await api.ok('/auth/me', { token: c.token })).pendingEmail).toBeNull();
    expect((await api.call('/auth/email/verify', { body: { token: new URL(b.devLink).searchParams.get('token') } })).status).toBe(400);

    // Someone else signs up with the address before the link is opened.
    await wait(c.id);
    const target = `race.${run}@test.unret.ro`;
    const d = await api.ok('/auth/email/change', { token: c.token, body: { email: target, password: c.password } });
    await api.ok('/auth/register', { body: { name: 'Quick Person', email: target, password: 'Strong-password-123', countryCode: 'RO', acceptTerms: true } });
    expect((await api.call('/auth/email/verify', { body: { token: new URL(d.devLink).searchParams.get('token') } })).status).toBe(409);
    expect((await api.ok('/auth/me', { token: c.token })).email).toBe(c.email);
  });

  it('with email confirmation switched off, the address changes right away', async () => {
    const c = await newCustomer(api, 'Instant Customer');
    process.env.EMAIL_VERIFICATION = 'off';
    try {
      const fresh = `instant.${run}@test.unret.ro`;
      expect(await api.ok('/auth/email/change', { token: c.token, body: { email: fresh, password: c.password } })).toMatchObject({ changed: true, email: fresh });
      expect((await api.ok('/auth/me', { token: c.token })).email).toBe(fresh);
    } finally { process.env.EMAIL_VERIFICATION = 'on'; }
  });
});
