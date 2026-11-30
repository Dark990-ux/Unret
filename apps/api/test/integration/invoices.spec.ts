import { vatOf } from '@unret/shared';
import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Plan invoices: one per paid month, never twice, with the buyer's billing details. (Test provider: no SmartBill.) */
let api: Api;
let pro: Awaited<ReturnType<typeof newProfessional>>;

beforeAll(async () => {
  api = await startApi();
  pro = await newProfessional(api, 'Paying Pro');
});
afterAll(async () => { await api.close(); });

it('VAT is worked out from prices that include it, only for a VAT payer', () => {
  expect(vatOf(12100, true, 21)).toEqual({ netMinor: 10000, vatMinor: 2100, rate: 21 });
  expect(vatOf(12100, false)).toEqual({ netMinor: 12100, vatMinor: 0, rate: 0 });
  expect(vatOf(12100, null)).toEqual({ netMinor: 12100, vatMinor: 0, rate: 0 });
});

it('billing details: only the professional, all needed fields', async () => {
  const c = await newCustomer(api);
  expect((await api.call('/professionals/me/billing', { token: c.token })).status).toBe(403);
  expect((await api.call('/professionals/me/billing', { method: 'PUT', token: pro.token, body: { billingName: 'Paying Pro SRL' } })).status).toBe(400);
  const b = await api.ok('/professionals/me/billing', { method: 'PUT', token: pro.token, body: { billingName: 'Paying Pro SRL', billingVatCode: 'ro 123 456', billingAddress: 'Str. Exemplu 1', billingCity: 'București', billingCounty: 'București' } });
  expect(b).toMatchObject({ billingVatCode: 'RO123456', complete: true });
});

it('paying for a plan makes an invoice; each renewal one more, never twice', async () => {
  const plans = await api.ok('/subscriptions/plans', { token: pro.token });
  const paid = (plans.plans ?? plans).find((p: any) => p.priceMinor > 0);
  await api.ok(`/subscriptions/subscribe/${paid.id}`, { token: pro.token, body: {} });
  let list = await api.ok('/invoices/mine', { token: pro.token });
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ status: 'ISSUED', series: 'TEST', test: true, grossMinor: paid.priceMinor, buyer: { name: 'Paying Pro SRL', vatCode: 'RO123456', county: 'București' } });
  expect(list[0].description).toMatch(/Abonament UNRET/);
  // The month is over: simulated renewal → second invoice; running it again adds nothing.
  await api.prisma.professionalSubscription.updateMany({ where: { professionalId: pro.professionalId, status: 'ACTIVE' }, data: { currentPeriodEnd: new Date(Date.now() - 60e3) } });
  const { SubscriptionsService } = await import('../../src/modules/subscriptions/subscriptions.module');
  const subs = api.app.get(SubscriptionsService);
  await subs.renewals();
  await subs.renewals();
  list = await api.ok('/invoices/mine', { token: pro.token });
  expect(list).toHaveLength(2);
  expect(new Set(list.map((i: any) => i.number)).size).toBe(2);
  // Another professional cannot read them.
  const other = await newProfessional(api, 'Other Pro');
  expect((await api.call(`/invoices/${list[0].id}`, { token: other.token })).status).toBe(404);
});
