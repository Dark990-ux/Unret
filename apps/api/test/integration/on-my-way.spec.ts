import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** "On my way": the customer sees when the professional arrives; a shared position is private and short-lived. */
let api: Api;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let jobId: string;

beforeAll(async () => {
  api = await startApi();
  customer = await newCustomer(api, 'Waiting Customer');
  pro = await newProfessional(api, 'Travelling Pro');
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Fix a door handle', description: 'The handle of the front door is loose and falls off.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  const start = new Date(Date.now() + 2 * 864e5);
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 10000, priceType: 'FIXED', description: 'Fix the handle, tighten the lock.', materialsIncluded: true, proposedStartAt: start.toISOString(), proposedEndAt: new Date(start.getTime() + 3600e3).toISOString() } });
  jobId = (await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } })).id;
});
afterAll(async () => { await api.close(); });

it('only on the day of the job, and only the professional', async () => {
  let j = await api.ok(`/jobs/${jobId}`, { token: pro.token });
  expect(j.allowedActions).not.toContain('on_my_way');
  expect((await api.call(`/jobs/${jobId}/on-my-way`, { token: pro.token, body: { etaMinutes: 15 } })).status).toBe(400);
  // Move the appointment to in 2 hours.
  const s = new Date(Date.now() + 2 * 3600e3);
  await api.prisma.job.update({ where: { id: jobId }, data: { scheduledStartAt: s, scheduledEndAt: new Date(s.getTime() + 3600e3) } });
  j = await api.ok(`/jobs/${jobId}`, { token: pro.token });
  expect(j.allowedActions).toContain('on_my_way');
  expect((await api.call(`/jobs/${jobId}/on-my-way`, { token: customer.token, body: { etaMinutes: 15 } })).status).toBe(403);
});

it('the customer sees the arrival time and gets a notification', async () => {
  const before = Date.now();
  await api.ok(`/jobs/${jobId}/on-my-way`, { token: pro.token, body: { etaMinutes: 20 } });
  const j = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(j.arrival).toMatchObject({ state: 'on_the_way', position: null });
  const eta = new Date(j.arrival.etaAt).getTime();
  expect(eta).toBeGreaterThanOrEqual(before + 20 * 60e3 - 1000);
  expect(eta).toBeLessThanOrEqual(Date.now() + 20 * 60e3 + 1000);
  const n = await api.prisma.notification.findFirst({ where: { userId: customer.id, type: 'PRO_ON_THE_WAY' }, orderBy: { createdAt: 'desc' } });
  expect(n?.title).toMatch(/on the way/);
  expect(n?.body).toMatch(/about 20 min/);
});

it('a shared position is shown to the customer, never raw on the job', async () => {
  await api.ok(`/jobs/${jobId}/location`, { token: pro.token, body: { lat: 44.44, lng: 26.11 } });
  const j = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(j.arrival.position).toMatchObject({ lat: 44.44, lng: 26.11 });
  expect(j.proLat).toBeNull();
  expect((await api.call(`/jobs/${jobId}/location`, { token: customer.token, body: { lat: 1, lng: 1 } })).status).toBe(403);
  // Running late: a new time, the customer is told again.
  await api.ok(`/jobs/${jobId}/on-my-way`, { token: pro.token, body: { etaMinutes: 30 } });
  const n = await api.prisma.notification.findFirst({ where: { userId: customer.id, type: 'PRO_ON_THE_WAY' }, orderBy: { createdAt: 'desc' } });
  expect(n?.title).toMatch(/new arrival time/);
  // Stop sharing: position gone, trip continues.
  const after = await api.ok(`/jobs/${jobId}/stop-sharing`, { token: pro.token, body: {} });
  expect(after.arrival).toMatchObject({ state: 'on_the_way', position: null });
});

it('arriving deletes the position and tells the customer', async () => {
  await api.prisma.job.update({ where: { id: jobId }, data: { proLat: 44.44, proLng: 26.11, proLocationAt: new Date() } });
  await api.ok(`/jobs/${jobId}/arrived`, { token: pro.token, body: {} });
  const row = await api.prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  expect(row).toMatchObject({ proLat: null, proLng: null, proLocationAt: null });
  expect(row.arrivedAt).toBeTruthy();
  const j = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(j.arrival).toMatchObject({ state: 'arrived', etaAt: null, position: null });
  expect(j.allowedActions).not.toContain('on_my_way');
  expect((await api.call(`/jobs/${jobId}/location`, { token: pro.token, body: { lat: 44.4, lng: 26.1 } })).status).toBe(400);
});

it('old trips are cleaned up', async () => {
  await api.prisma.job.update({ where: { id: jobId }, data: { arrivedAt: null, enRouteAt: new Date(Date.now() - 4 * 3600e3), proLat: 44.4, proLng: 26.1, proLocationAt: new Date(Date.now() - 4 * 3600e3) } });
  const j = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(j.arrival).toBeNull();
  const { JobsService } = await import('../../src/modules/jobs/jobs.service');
  expect(await api.app.get(JobsService).clearOldPositions()).toBeGreaterThanOrEqual(1);
  expect((await api.prisma.job.findUniqueOrThrow({ where: { id: jobId } })).proLat).toBeNull();
});
