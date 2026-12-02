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
  expect(j.coupon).toMatchObject({ used: true, discountMinor: 3000 });
  // Only for the first job.
  expect(await api.ok('/coupons/welcome', { token: c.token })).toBeNull();
  const second = await job(c);
  expect((await api.ok(`/jobs/${second}`, { token: c.token })).coupon).toBeNull();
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
