import { PayoutsService } from '../../src/modules/payments/payouts.service';
import { adminMfaRequired } from '../../src/common/guards';
import { Api, newCustomer, newProfessional, startApi, tag } from '../helpers';

/** Abuse and race conditions: fake files, absurd prices, password guessing, money processed twice. */
let api: Api;
let base: string;
let admin: string;
let pro: Awaited<ReturnType<typeof newProfessional>>;

beforeAll(async () => {
  api = await startApi();
  base = (await api.app.getUrl()).replace('[::1]', '127.0.0.1') + '/api/v1';
  admin = await api.login('admin@unret.ro');
  pro = await newProfessional(api, 'Hardening Pro');
});
afterAll(async () => { await api.close(); });

async function upload(token: string, purpose: string, body: Buffer | string, type: string, name: string) {
  const form = new FormData();
  form.append('purpose', purpose);
  form.append('file', new Blob([body], { type }), name);
  const r = await fetch(`${base}/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  return { status: r.status, data: await r.json() };
}

async function paidJob(customer: { token: string }, priceMinor = 30000) {
  const r = await api.ok('/requests', { token: customer.token, body: { categoryId: pro.categoryId, title: 'Fix a wobbly table', description: 'One table leg is loose and needs fixing.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'PLATFORM', publish: true, professionalId: pro.professionalId } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor, priceType: 'FIXED', description: 'Glue and screw the leg back.', materialsIncluded: true } });
  const jobId = (await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'PLATFORM' } })).id as string;
  const c = await api.ok(`/payments/jobs/${jobId}/checkout`, { token: customer.token, body: {} });
  return { jobId, paymentId: c.paymentId as string };
}

describe('uploads', () => {
  it('a page renamed to .pdf is refused; a real PDF is accepted', async () => {
    const c = await newCustomer(api, 'Pdf Customer');
    expect((await upload(c.token, 'request', '<html><script>alert(1)</script></html>', 'application/pdf', 'invoice.pdf')).status).toBe(400);
    expect((await upload(c.token, 'request', '%PDF-1.4\n%%EOF\n', 'application/pdf', 'invoice.pdf')).status).toBe(201);
  });

  it('an SVG logo is stored as a plain PNG picture (no scripts can survive)', async () => {
    const c = await newCustomer(api, 'Svg Customer');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" onload="alert(1)"><rect width="20" height="20" fill="red"/></svg>';
    const r = await upload(c.token, 'logo', svg, 'image/svg+xml', 'logo.svg');
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ mime: 'image/png', name: 'logo.png' });
    expect(r.data.key).toMatch(/\.png$/);
  });
});

it('prices above the most a card payment can take are refused (no overflow, no absurd offers)', async () => {
  const c = await newCustomer(api, 'Price Customer');
  const r = await api.ok('/requests', { token: c.token, body: { categoryId: pro.categoryId, title: 'Hang two shelves', description: 'Two wall shelves in the living room.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId } });
  const offer = (priceMinor: number) => api.call('/offers', { token: pro.token, body: { requestId: r.id, priceMinor, priceType: 'FIXED', description: 'Drill, plug and hang both shelves.', materialsIncluded: false } });
  expect((await offer(1e15)).status).toBe(400);
  expect((await offer(100_000_000)).status).toBe(400);
  expect((await offer(20000)).status).toBe(201);
});

it('after 10 wrong passwords the account waits, even with the right password', async () => {
  const c = await newCustomer(api, 'Lockout Customer');
  for (let i = 0; i < 10; i++) expect((await api.call('/auth/login', { body: { identifier: c.email, password: `wrong-${i}` } })).status).toBe(401);
  const r = await api.call('/auth/login', { body: { identifier: c.email, password: c.password } });
  expect(r.status).toBe(429);
  expect(r.data.code).toBe('ACCOUNT_LOCKED');
  // Others are not affected.
  const other = await newCustomer(api, 'Unlocked Customer');
  expect((await api.call('/auth/login', { body: { identifier: other.email, password: other.password } })).status).toBe(200);
});

describe('money is never processed twice', () => {
  it('the payment result arriving several times at once is recorded once', async () => {
    const c = await newCustomer(api, 'Race Customer');
    const { jobId, paymentId } = await paidJob(c);
    await Promise.all(Array.from({ length: 5 }, () => api.call(`/payments/${paymentId}/mock-confirm`, { token: c.token, body: { outcome: 'succeed' } })));
    expect(await api.prisma.jobEvent.count({ where: { jobId, type: 'PAYMENT_SUCCEEDED' } })).toBe(1);
    expect(await api.prisma.auditLog.count({ where: { entityId: paymentId, action: 'payment.succeeded' } })).toBe(1);
  });

  it('a payout released by several events at once is sent once', async () => {
    const c = await newCustomer(api, 'Payout Race Customer');
    const { jobId, paymentId } = await paidJob(c);
    await api.ok(`/payments/${paymentId}/mock-confirm`, { token: c.token, body: { outcome: 'succeed' } });
    await api.ok('/payments/payout-account', { method: 'PUT', token: pro.token, body: { holderName: 'Hardening Pro', iban: 'RO49AAAA1B31007593840000' } });
    // The account above may already have paid out jobs waiting for it; this job is completed only now.
    await api.prisma.job.update({ where: { id: jobId }, data: { status: 'COMPLETED' } });
    const payouts = api.app.get(PayoutsService);
    await Promise.all([payouts.releaseForJob(jobId), payouts.releaseForJob(jobId), payouts.releaseWaiting(pro.professionalId)]);
    expect(await api.prisma.auditLog.count({ where: { entityId: paymentId, action: 'payment.payout.sent' } })).toBe(1);
    expect(await api.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).toMatchObject({ payoutStatus: 'SENT' });
  });

  it('two refunds at the same moment cannot return more than was paid', async () => {
    const c = await newCustomer(api, 'Refund Race Customer');
    const { paymentId } = await paidJob(c, 10000);
    await api.ok(`/payments/${paymentId}/mock-confirm`, { token: c.token, body: { outcome: 'succeed' } });
    const results = await Promise.all([1, 2].map(() => api.call(`/payments/${paymentId}/refund`, { token: admin, body: { amountMinor: 6000, reason: `test ${tag()}` } })));
    expect(results.filter((r) => r.status < 300)).toHaveLength(1);
    expect((await api.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).refundedMinor).toBe(6000);
  });
});

it('administrators need two-factor authentication in production unless switched off', () => {
  expect(adminMfaRequired(undefined, 'production')).toBe(true);
  expect(adminMfaRequired('false', 'production')).toBe(false);
  expect(adminMfaRequired(undefined, 'development')).toBe(false);
  expect(adminMfaRequired('true', 'test')).toBe(true);
});
