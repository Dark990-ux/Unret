import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Offer templates: saved offers a professional sends again in two taps. */
let api: Api;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let other: Awaited<ReturnType<typeof newProfessional>>;
let customer: Awaited<ReturnType<typeof newCustomer>>;
const tpl = (extra: object = {}) => ({ name: 'Socket replacement', priceMinor: 15000, priceType: 'FIXED', description: 'Replace one socket, test the circuit, clean up.', materialsIncluded: false, materialsNote: 'Socket bought separately', durationMinutes: 60, ...extra });

beforeAll(async () => {
  api = await startApi();
  pro = await newProfessional(api, 'Template Pro');
  other = await newProfessional(api, 'Other Pro');
  customer = await newCustomer(api, 'Template Customer');
});
afterAll(async () => { await api.close(); });

let ids: Record<string, string> = {};
it('a professional saves templates; customers cannot', async () => {
  let list = await api.ok('/offer-templates', { token: pro.token, body: tpl() });
  list = await api.ok('/offer-templates', { token: pro.token, body: tpl({ name: 'Shelf mounting', categoryId: pro.categoryId, priceMinor: 10000, description: 'Mount one shelf on concrete or brick.', durationMinutes: null }) });
  expect(list.map((t: any) => t.name).sort()).toEqual(['Shelf mounting', 'Socket replacement']);
  ids = Object.fromEntries(list.map((t: any) => [t.name, t.id]));
  expect(list.find((t: any) => t.name === 'Shelf mounting').categoryName).toBeTruthy();
  expect((await api.call('/offer-templates', { token: customer.token, body: tpl() })).status).toBe(403);
  // A service the professional does not offer is refused.
  const electrical = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'electrical' } });
  expect((await api.call('/offer-templates', { token: pro.token, body: tpl({ categoryId: electrical.id }) })).status).toBe(400);
});

it('templates are private to their professional', async () => {
  expect(await api.ok('/offer-templates', { token: other.token })).toEqual([]);
  expect((await api.call(`/offer-templates/${ids['Socket replacement']}`, { method: 'PATCH', token: other.token, body: tpl({ name: 'Stolen' }) })).status).toBe(404);
  expect((await api.call(`/offer-templates/${ids['Socket replacement']}`, { method: 'DELETE', token: other.token })).status).toBe(404);
});

it('for a request, templates of its service come first; using one counts', async () => {
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Mount two shelves', description: 'Two shelves in the living room, concrete wall.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  const list = await api.ok(`/offer-templates?requestId=${r.id}`, { token: pro.token });
  expect(list[0].name).toBe('Shelf mounting');
  const t = list[0];
  await api.ok('/offers', { token: pro.token, body: { requestId: r.id, templateId: t.id, priceMinor: 20000, priceType: t.priceType, description: t.description, materialsIncluded: t.materialsIncluded } });
  const after = await api.ok('/offer-templates', { token: pro.token });
  expect(after[0]).toMatchObject({ name: 'Shelf mounting', useCount: 1 });
  expect(after[0].lastUsedAt).toBeTruthy();
  // Another professional's template id does not count.
  expect((await api.prisma.offerTemplate.findUniqueOrThrow({ where: { id: ids['Socket replacement'] } })).useCount).toBe(0);
});

it('edit and delete', async () => {
  let list = await api.ok(`/offer-templates/${ids['Socket replacement']}`, { method: 'PATCH', token: pro.token, body: tpl({ priceMinor: 16000 }) });
  expect(list.find((t: any) => t.id === ids['Socket replacement']).priceMinor).toBe(16000);
  list = await api.ok(`/offer-templates/${ids['Socket replacement']}`, { method: 'DELETE', token: pro.token });
  expect(list).toHaveLength(1);
});
