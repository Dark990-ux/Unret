import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Professionals rate customers privately; other professionals see only a fair summary. */
let api: Api;
let customer: Awaited<ReturnType<typeof newCustomer>>;

beforeAll(async () => {
  api = await startApi();
  customer = await newCustomer(api, 'Rated Customer');
});
afterAll(async () => { await api.close(); });

/** A job between `customer` and a new professional; completed unless said otherwise. */
async function job(opts: { complete?: boolean } = {}) {
  const pro = await newProfessional(api, 'Rating Pro');
  const r = await api.ok('/requests', { token: customer.token, body: { categoryId: pro.categoryId, title: 'Assemble a wardrobe', description: 'A two-door wardrobe, flat pack, already in the room.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 15000, priceType: 'FIXED', description: 'Assemble and fix it to the wall.', materialsIncluded: true } });
  const j = await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } });
  if (opts.complete !== false) {
    await api.ok(`/jobs/${j.id}/start`, { token: pro.token, body: {} });
    await api.ok(`/jobs/${j.id}/confirm-completion`, { token: pro.token, body: {} });
    await api.ok(`/jobs/${j.id}/confirm-completion`, { token: customer.token, body: {} });
  }
  return { pro, jobId: j.id as string };
}
async function summarySeenBy(pro: { token: string; professionalId: string; categoryId: string }) {
  const r = await api.ok('/requests', { token: customer.token, body: { categoryId: pro.categoryId, title: 'Mount a mirror', description: 'One large mirror in the hallway, concrete wall.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId } });
  return (await api.ok(`/requests/${r.id}`, { token: pro.token })).customerSummary;
}

it('only after a completed job, only the professional, only once', async () => {
  const open = await job({ complete: false });
  expect((await api.ok(`/jobs/${open.jobId}`, { token: open.pro.token })).canRateCustomer).toBe(false);
  expect((await api.call(`/jobs/${open.jobId}/rate-customer`, { token: open.pro.token, body: { overall: 5 } })).status).toBe(400);
  const done = await job();
  expect((await api.ok(`/jobs/${done.jobId}`, { token: done.pro.token })).canRateCustomer).toBe(true);
  expect((await api.call(`/jobs/${done.jobId}/rate-customer`, { token: customer.token, body: { overall: 1 } })).status).toBe(403);
  await api.ok(`/jobs/${done.jobId}/rate-customer`, { token: done.pro.token, body: { overall: 5, tags: ['clear', 'paid_on_time'] } });
  expect((await api.call(`/jobs/${done.jobId}/rate-customer`, { token: done.pro.token, body: { overall: 4 } })).status).toBe(400);
  expect((await api.call(`/jobs/${done.jobId}/rate-customer`, { token: done.pro.token, body: { overall: 9 } })).status).toBe(400);
});

it('one rating: no average, no warning; one bad report never brands the customer', async () => {
  const bad = await job();
  await api.ok(`/jobs/${bad.jobId}/rate-customer`, { token: bad.pro.token, body: { overall: 1, flags: ['late_payment'] } });
  const viewer = await newProfessional(api, 'Viewing Pro');
  const s = await summarySeenBy(viewer);
  expect(s.ratings).toBe(2);
  expect(s.average).toBeNull();
  expect(s.warnings).toEqual([]);
});

it('from 3 ratings an average; a problem shows when 2 different professionals report it', async () => {
  const third = await job();
  await api.ok(`/jobs/${third.jobId}/rate-customer`, { token: third.pro.token, body: { overall: 3, flags: ['late_payment'], tags: ['paid_on_time'] } });
  const viewer = await newProfessional(api, 'Viewing Pro 2');
  const s = await summarySeenBy(viewer);
  expect(s.average).toBe(3);
  expect(s.warnings).toEqual([{ flag: 'late_payment', count: 2 }]);
  expect(s.praise).toEqual([{ tag: 'paid_on_time', count: 2 }]);
  // Never who rated, never notes.
  expect(JSON.stringify(s)).not.toMatch(/professionalId|note/);
});

it('the customer never sees it on their own request; "rude" goes to the team; it is in their data export', async () => {
  const r = await api.ok('/requests/mine?filter=all&pageSize=1', { token: customer.token });
  const mine = await api.ok(`/requests/${r.items[0].id}`, { token: customer.token });
  expect(mine.customerSummary).toBeUndefined();
  const x = await job();
  await api.ok(`/jobs/${x.jobId}/rate-customer`, { token: x.pro.token, body: { overall: 1, flags: ['rude'], note: 'Shouted at me' } });
  expect(await api.prisma.report.count({ where: { targetType: 'USER', targetId: customer.id } })).toBe(1);
  const exp = await api.ok('/users/me/export', { token: customer.token });
  expect(exp.customerRatingsReceived.ratings).toHaveLength(4);
  expect(JSON.stringify(exp.customerRatingsReceived)).not.toMatch(/Shouted|professionalId/);
});
