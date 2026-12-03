import { CONTACT_PLACEHOLDER as P } from '@unret/shared';
import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Contact details stay inside UNRET until there is an accepted job. */
let api: Api;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let requestId: string;

beforeAll(async () => {
  api = await startApi();
  customer = await newCustomer(api, 'Chatty Customer');
  pro = await newProfessional(api, 'Chatty Pro');
});
afterAll(async () => { await api.close(); });

it('requests: hidden in what professionals read', async () => {
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Mount a TV, call 0722 123 456', description: 'A 55 inch TV on concrete. Email me at ana.test@gmail.com or WhatsApp wa.me/40722123456. Budget 300 lei.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  requestId = r.id;
  const seen = await api.ok(`/requests/${requestId}`, { token: pro.token });
  expect(seen.title).toBe(`Mount a TV, call ${P}`);
  expect(seen.description).toBe(`A 55 inch TV on concrete. Email me at ${P} or WhatsApp ${P}. Budget 300 lei.`);
  // The attempt is recorded, the number is not.
  const log = await api.prisma.auditLog.findMany({ where: { actorId: customer.id, action: 'contact.hidden' } });
  expect(log.length).toBeGreaterThan(0);
  expect(JSON.stringify(log.map((l) => l.metadata))).not.toMatch(/722/);
});

it('chat and offers before an accepted job: hidden, and the sender is told', async () => {
  const conv = await api.ok('/conversations', { token: pro.token, body: { requestId } });
  const sent = await api.ok(`/conversations/${conv.id}/messages`, { token: pro.token, body: { body: 'Hi! Call me on +40 733 999 888, easier.' } });
  expect(sent).toMatchObject({ body: `Hi! Call me on ${P}, easier.`, contactHidden: true });
  const ok = await api.ok(`/conversations/${conv.id}/messages`, { token: customer.token, body: { body: 'The TV is 55 inch, 2 floors up, price around 300 lei?' } });
  expect(ok).toMatchObject({ body: 'The TV is 55 inch, 2 floors up, price around 300 lei?', contactHidden: false });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId, priceMinor: 30000, priceType: 'FIXED', description: 'Mount the TV. Questions: 0733999888', materialsIncluded: false, message: 'Mail: ion@pro.ro' } });
  expect(o.latest?.description ?? o.revisions?.[0]?.description).toContain(P);
});

it('after the offer is accepted, they can share contacts freely', async () => {
  const offers = await api.ok(`/offers/request/${requestId}`, { token: customer.token });
  await api.ok(`/offers/${offers[0].id}/accept`, { token: customer.token, body: { revision: offers[0].currentRevision, paymentMethod: 'CASH' } });
  const conv = await api.ok('/conversations', { token: pro.token, body: { requestId } });
  const sent = await api.ok(`/conversations/${conv.id}/messages`, { token: pro.token, body: { body: 'See you tomorrow, my number is 0733 999 888' } });
  expect(sent).toMatchObject({ body: 'See you tomorrow, my number is 0733 999 888', contactHidden: false });
});

it('public profile texts are always cleaned', async () => {
  await api.ok('/professionals/me', { method: 'PATCH', token: pro.token, body: { headline: 'Handyman · 0744 555 666', biography: 'Twenty years of experience with furniture, TVs and shelves. Write to me: handy.man@yahoo.com, or facebook.com/handyman' } });
  const p = await api.ok(`/professionals/${pro.professionalId}`);
  expect(p.headline).toBe(`Handyman · ${P}`);
  expect(p.biography).not.toMatch(/yahoo|facebook|@/);
});
