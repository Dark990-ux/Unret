import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Reminders that bring people back: each sent once, only during the day, and only if the person wants them. */
let api: Api;
let svc: { sweep: (now?: Date, force?: boolean) => Promise<Record<string, number>> };
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
const ago = (h: number) => new Date(Date.now() - h * 3600e3);
const notes = (userId: string, type: string) => api.prisma.notification.count({ where: { userId, type } });

beforeAll(async () => {
  api = await startApi();
  const { EngagementService } = await import('../../src/modules/engagement/engagement.module');
  svc = api.app.get(EngagementService);
  customer = await newCustomer(api, 'Busy Customer');
  pro = await newProfessional(api, 'Reminded Pro');
});
afterAll(async () => { await api.close(); });

async function request(title = 'Repair a leaking tap', professionalId?: string) {
  return api.ok('/requests', { token: customer.token, body: { categoryId: pro.categoryId, title, description: 'The kitchen tap leaks at the base and needs a new seal.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: professionalId ?? pro.professionalId } });
}

it('nothing is sent at night', async () => {
  const night = new Date(); night.setUTCHours(1, 0, 0, 0); // 03:00 or 04:00 in Romania
  expect(await svc.sweep(night)).toEqual({});
});

it('offers waiting a day: the customer is reminded once', async () => {
  const r = await request();
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 12000, priceType: 'FIXED', description: 'Replace the seal and test.', materialsIncluded: true } });
  await svc.sweep(new Date(), true);
  expect(await notes(customer.id, 'OFFERS_WAITING')).toBe(0); // too early
  await api.prisma.offer.update({ where: { id: o.id }, data: { createdAt: ago(25) } });
  await svc.sweep(new Date(), true);
  await svc.sweep(new Date(), true);
  const n = await api.prisma.notification.findMany({ where: { userId: customer.id, type: 'OFFERS_WAITING' } });
  expect(n).toHaveLength(1);
  expect(n[0].title).toMatch(/offer is waiting for "Repair a leaking tap"/);
});

it('a professional gets one morning summary of requests not answered yet', async () => {
  await request('Mount a bathroom mirror');
  await svc.sweep(new Date(), true);
  await svc.sweep(new Date(), true);
  const n = await api.prisma.notification.findMany({ where: { userId: (await api.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.professionalId } })).userId, type: 'REQUESTS_DIGEST' } });
  expect(n).toHaveLength(1);
  expect(n[0].body).toMatch(/Mount a bathroom mirror/);
  expect(n[0].body).not.toMatch(/leaking tap/); // already answered with an offer
});

it('review reminder 2 days after a job, draft reminder after a day', async () => {
  const r = await request('Fix a squeaky door');
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 8000, priceType: 'FIXED', description: 'Oil and adjust the hinges.', materialsIncluded: true } });
  const job = await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } });
  await api.prisma.job.update({ where: { id: job.id }, data: { status: 'COMPLETED', completedAt: ago(50) } });
  const draft = await api.ok('/requests', { token: customer.token, body: { categoryId: pro.categoryId, title: 'Paint the balcony door', description: 'The balcony door frame needs sanding and a new coat of paint.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: false } });
  await api.prisma.serviceRequest.update({ where: { id: draft.id }, data: { createdAt: ago(30) } });
  await svc.sweep(new Date(), true);
  expect((await api.prisma.notification.findFirstOrThrow({ where: { userId: customer.id, type: 'REVIEW_REMINDER' } })).title).toMatch(/How did .* do\?/);
  expect((await api.prisma.notification.findFirstOrThrow({ where: { userId: customer.id, type: 'DRAFT_REMINDER' } })).title).toMatch(/Paint the balcony door/);
});

it('switched off in settings: not sent', async () => {
  const other = await newCustomer(api, 'Quiet Customer');
  await api.ok('/notifications/preferences', { method: 'PUT', token: other.token, body: { items: [{ type: 'DRAFT_REMINDER', inApp: false, email: false, push: false, sms: false }] } });
  const d = await api.ok('/requests', { token: other.token, body: { categoryId: pro.categoryId, title: 'Hang curtains', description: 'Three curtain rods to mount above the windows.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: false } });
  await api.prisma.serviceRequest.update({ where: { id: d.id }, data: { createdAt: ago(30) } });
  await svc.sweep(new Date(), true);
  expect(await notes(other.id, 'DRAFT_REMINDER')).toBe(0);
});
