import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Coupons: UNRET pays the discount out of its fee; the professional always gets the full price. */
let api: Api;
let admin: string;
let pro: Awaited<ReturnType<typeof newProfessional>>;

beforeAll(async () => {
  api = await startApi();
  admin = await api.login('admin@unret.ro');
  pro = await newProfessional(api, 'Coupon Pro');
});
afterAll(async () => { await api.close(); });

async function job(customer: { token: string }, priceMinor = 30000) {
  const r = await api.ok('/requests', { token: customer.token, body: { categoryId: pro.categoryId, title: 'Fix a kitchen cabinet door', description: 'The hinge of a kitchen cabinet door is broken and needs replacing.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'PLATFORM', publish: true, professionalId: pro.professionalId } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor, priceType: 'FIXED', description: 'Replace the hinge and adjust the door.', materialsIncluded: true } });
  return (await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'PLATFORM' } })).id as string;
}
const pay = async (token: string, jobId: string) => {
  const c = await api.ok(`/payments/jobs/${jobId}/checkout`, { token, body: {} });
  await api.ok(`/payments/${c.paymentId}/mock-confirm`, { token, body: { outcome: 'succeed' } });
  return c;
};

it('a new customer gets the welcome discount by itself; the professional still gets the full price', async () => {
  const c = await newCustomer(api, 'New Coupon Customer');
  expect(await api.ok('/coupons/welcome', { token: c.token })).toMatchObject({ percentOff: 10 });
  const jobId = await job(c);
  expect((await api.ok(`/jobs/${jobId}`, { token: c.token })).coupon).toMatchObject({ code: 'BUNVENIT10', discountMinor: 3000, auto: true });
  const checkout = await pay(c.token, jobId);
  expect(checkout).toMatchObject({ amountMinor: 27000, discountMinor: 3000, couponCode: 'BUNVENIT10', platformFeeMinor: 0 });
  const p = await api.prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
  // Without the coupon: 300 lei − 30 lei fee − card fee. With it: the same for the professional.
  expect(p.payoutMinor).toBe(30000 - 3000 - p.providerFeeMinor);
  const j = await api.ok(`/jobs/${jobId}`, { token: c.token });
  expect(j.payment.remainingMinor).toBe(0);
  expect(j.coupon).toMatchObject({ used: true, usedMinor: 3000, discountMinor: 0 });
  // Only for the first job.
  expect(await api.ok('/coupons/welcome', { token: c.token })).toBeNull();
  const second = await job(c);
  expect((await api.ok(`/jobs/${second}`, { token: c.token })).coupon).toBeNull();
});

it('a deposit and the rest each get their part of the discount: the whole job gets what was promised', async () => {
  const c = await newCustomer(api, 'Split Coupon Customer');
  const r = await api.ok('/requests', { token: c.token, body: { categoryId: pro.categoryId, title: 'Mount four new sockets', description: 'Four new sockets on the living room wall, cable from the existing box.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'PLATFORM', publish: true, professionalId: pro.professionalId } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 45000, priceType: 'FIXED', description: 'Four sockets, cable in a channel, final check.', materialsIncluded: true, depositPercent: 20 } });
  const jobId = (await api.ok(`/offers/${o.id}/accept`, { token: c.token, body: { revision: 1, paymentMethod: 'PLATFORM' } })).id as string;

  // Before paying: −45 lei on the whole job, −9 lei if only the 90 lei deposit is paid now.
  expect((await api.ok(`/jobs/${jobId}`, { token: c.token })).coupon).toMatchObject({ code: 'BUNVENIT10', discountMinor: 4500, depositDiscountMinor: 900, usedMinor: 0, used: false });

  const dep = await api.ok(`/payments/jobs/${jobId}/checkout`, { token: c.token, body: { part: 'deposit' } });
  expect(dep).toMatchObject({ kind: 'DEPOSIT', amountMinor: 8100, discountMinor: 900 });
  await api.ok(`/payments/${dep.paymentId}/mock-confirm`, { token: c.token, body: { outcome: 'succeed' } });

  // The rest keeps the same discount: −36 lei on 360 lei.
  const mid = await api.ok(`/jobs/${jobId}`, { token: c.token });
  expect(mid.payment.remainingMinor).toBe(36000);
  expect(mid.coupon).toMatchObject({ code: 'BUNVENIT10', discountMinor: 3600, usedMinor: 900, used: false });

  const rest = await pay(c.token, jobId);
  expect(rest).toMatchObject({ kind: 'BALANCE', amountMinor: 32400, discountMinor: 3600 });
  const done = await api.ok(`/jobs/${jobId}`, { token: c.token });
  expect(done.payment.remainingMinor).toBe(0);
  expect(done.coupon).toMatchObject({ used: true, usedMinor: 4500, discountMinor: 0 });
  // Paid by the customer: 81 + 324 = 405 lei; the job counts once for "first job" and "per customer" limits.
  const paid = await api.prisma.payment.findMany({ where: { jobId, status: 'SUCCEEDED' } });
  expect(paid.reduce((s, p) => s + p.grossMinor, 0)).toBe(40500);
  expect(await api.ok('/coupons/welcome', { token: c.token })).toBeNull();
  // The history stores keys and values, translated by each screen.
  const history = (await api.ok(`/jobs/${jobId}`, { token: c.token })).events;
  expect(history.find((e: any) => e.type === 'CREATED').data).toEqual({ key: 'Offer v{revision} accepted', vars: { revision: 1 } });
  expect(history.find((e: any) => e.type === 'PAYMENT_SUCCEEDED').data).toEqual({ key: '{amount}', vars: { amount: { money: 8100, currency: 'RON' } } });
});

it('a fixed-amount code and an "at most" limit count for the whole job, not for each payment', async () => {
  const code = `SPLIT${Date.now().toString(36).toUpperCase()}`;
  await api.ok('/admin/coupons', { token: admin, body: { code, title: '-20%, at most 25 lei', percentOff: 20, maxDiscountMinor: 2500 } });
  const c = await newCustomer(api, 'Capped Coupon Customer');
  const r = await api.ok('/requests', { token: c.token, body: { categoryId: pro.categoryId, title: 'Replace a broken door lock', description: 'The front door lock is broken and must be replaced with a new one.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'PLATFORM', publish: true, professionalId: pro.professionalId } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 30000, priceType: 'FIXED', description: 'New lock, fitted and tested.', materialsIncluded: true, depositPercent: 50 } });
  const jobId = (await api.ok(`/offers/${o.id}/accept`, { token: c.token, body: { revision: 1, paymentMethod: 'PLATFORM' } })).id as string;
  await api.ok(`/payments/jobs/${jobId}/coupon`, { token: c.token, body: { code } });
  // Deposit 150 lei: 20% = 30 lei, but at most 25 lei for the whole job (and never more than UNRET's 15 lei fee).
  const dep = await api.ok(`/payments/jobs/${jobId}/checkout`, { token: c.token, body: { part: 'deposit' } });
  expect(dep.discountMinor).toBe(1500);
  await api.ok(`/payments/${dep.paymentId}/mock-confirm`, { token: c.token, body: { outcome: 'succeed' } });
  // The rest gets only what is left of the 25 lei: 10 lei.
  const rest = await pay(c.token, jobId);
  expect(rest.discountMinor).toBe(1000);
});

it('the team creates a code; it never costs more than UNRET earns on the payment', async () => {
  const code = `TEST${Date.now().toString(36).toUpperCase()}`;
  const created = await api.ok('/admin/coupons', { token: admin, body: { code, title: '-50 lei', amountOffMinor: 5000 } });
  expect(created.code).toBe(code);
  expect((await api.call('/admin/coupons', { token: pro.token, body: { code: 'NOPE1', title: 'x', percentOff: 5 } })).status).toBe(403);
  const c = await newCustomer(api, 'Code Customer');
  await pay(c.token, await job(c, 10000)); // first job (welcome offer) done
  const jobId = await job(c, 30000);
  expect((await api.call(`/payments/jobs/${jobId}/coupon`, { token: c.token, body: { code: 'NUEXISTA' } })).status).toBe(400);
  const j = await api.ok(`/payments/jobs/${jobId}/coupon`, { token: c.token, body: { code: code.toLowerCase() } });
  // 50 lei asked, but UNRET's fee on 300 lei is 30 lei: the discount is 30 lei.
  expect(j.coupon).toMatchObject({ code, discountMinor: 3000, auto: false });
  const checkout = await pay(c.token, jobId);
  expect(checkout.amountMinor).toBe(27000);
  // Used once per customer.
  const third = await job(c, 30000);
  expect((await api.call(`/payments/jobs/${third}/coupon`, { token: c.token, body: { code } })).data.message).toMatch(/already used/);
  const list = await api.ok('/admin/coupons', { token: admin });
  expect(list.find((x: any) => x.code === code)).toMatchObject({ used: 1, costMinor: 3000 });
  // Switched off: no longer accepted.
  await api.ok(`/admin/coupons/${created.id}`, { method: 'PATCH', token: admin, body: { active: false } });
  const other = await newCustomer(api, 'Late Customer');
  await pay(other.token, await job(other, 10000));
  expect((await api.call(`/payments/jobs/${await job(other, 30000)}/coupon`, { token: other.token, body: { code } })).status).toBe(400);
});
