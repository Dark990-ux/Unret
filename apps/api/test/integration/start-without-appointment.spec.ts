import { Api, newCustomer, newProfessional, startApi } from '../helpers';

let api: Api;
beforeAll(async () => { api = await startApi(); });
afterAll(async () => { await api.close(); });

it('starting work with no agreed time saves the start time as the appointment', async () => {
  const customer = await newCustomer(api);
  const pro = await newProfessional(api);
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Hang a mirror', description: 'One mirror in the hallway.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 8000, priceType: 'FIXED', description: 'Hang it level.', materialsIncluded: false } });
  const job = await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } });
  expect(job.scheduledStartAt).toBeNull();

  const before = Date.now();
  const started = await api.ok(`/jobs/${job.id}/start`, { token: pro.token, body: {} });
  expect(started.status).toBe('IN_PROGRESS');
  expect(new Date(started.scheduledStartAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
  const e = started.events.find((x: any) => x.toStatus === 'IN_PROGRESS');
  expect(e.data).toEqual({ key: 'Started without an agreed appointment · the start time was saved as the appointment' });
});
