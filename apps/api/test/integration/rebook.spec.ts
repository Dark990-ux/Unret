import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** "Book again": the professionals a customer used before, and repeating a past job in one tap. */
let api: Api;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let stranger: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let savedPro: Awaited<ReturnType<typeof newProfessional>>;
let jobId: string;

beforeAll(async () => {
  api = await startApi();
  customer = await newCustomer(api, 'Rebook Customer');
  stranger = await newCustomer(api, 'Someone Else');
  pro = await newProfessional(api, 'Cleaner For Rebook');
  savedPro = await newProfessional(api, 'Saved Handyman');
  // A finished job: direct request → offer → accepted → completed.
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'General cleaning, 2-room flat', description: 'Kitchen, bathroom, two rooms, windows inside.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, addressText: 'Str. Exemplu 7, ap. 3', availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  const start = new Date(Date.now() + 2 * 864e5);
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 25000, priceType: 'FIXED', description: 'Cleaning as described.', materialsIncluded: true, proposedStartAt: start.toISOString(), proposedEndAt: new Date(start.getTime() + 3 * 3600e3).toISOString() } });
  const job = await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } });
  jobId = job.id;
  await api.prisma.job.update({ where: { id: jobId }, data: { status: 'COMPLETED', completedAt: new Date() } });
  await api.ok(`/users/me/saved/${savedPro.professionalId}`, { method: 'POST', token: customer.token });
});
afterAll(async () => { await api.close(); });

it('lists the professionals I hired (most recent first) and the ones I saved', async () => {
  const list = await api.ok('/rebook/professionals', { token: customer.token });
  expect(list.map((x: any) => x.professionalId)).toEqual([pro.professionalId, savedPro.professionalId]);
  expect(list[0]).toMatchObject({ timesHired: 1, saved: false, lastJob: { id: jobId, title: 'General cleaning, 2-room flat', priceMinor: 25000 }, bookNow: null });
  expect(list[1]).toMatchObject({ timesHired: 0, saved: true, lastJob: null });
  expect(await api.ok('/rebook/professionals', { token: stranger.token })).toEqual([]);
});

it('gives the details to repeat a past job, only to its customer', async () => {
  const r = await api.ok(`/rebook/jobs/${jobId}`, { token: customer.token });
  expect(r).toMatchObject({ professionalId: pro.professionalId, available: true, categoryId: pro.categoryId, title: 'General cleaning, 2-room flat',
    description: 'Kitchen, bathroom, two rooms, windows inside.', city: 'București', addressText: 'Str. Exemplu 7, ap. 3', paymentMethod: 'CASH', lastPriceMinor: 25000, bookNow: null });
  expect((await api.call(`/rebook/jobs/${jobId}`, { token: stranger.token })).status).toBe(404);
  expect((await api.call(`/rebook/jobs/${jobId}`, { token: pro.token })).status).toBe(404);
});

it('suggests "Book now" when the professional sells that service at a fixed price', async () => {
  await api.ok('/professionals/me/services', { method: 'PUT', token: pro.token, body: { services: [{ categoryId: pro.categoryId, pricingType: 'FIXED', indicativePriceMinor: 24000, isPrimary: true, instantBook: true, durationMinutes: 180 }] } });
  await api.prisma.professionalProfile.update({ where: { id: pro.professionalId }, data: { visibility: 'PUBLIC' } });
  const r = await api.ok(`/rebook/jobs/${jobId}`, { token: customer.token });
  expect(r.bookNow).toEqual({ categoryId: pro.categoryId, priceMinor: 24000, currency: 'RON', durationMinutes: 180 });
  const list = await api.ok('/rebook/professionals', { token: customer.token });
  expect(list[0].bookNow).toMatchObject({ priceMinor: 24000 });
});

it('the repeated request goes straight to the same professional', async () => {
  const d = await api.ok(`/rebook/jobs/${jobId}`, { token: customer.token });
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: d.categoryId, title: d.title, description: d.description, serviceMode: d.serviceMode, city: d.city, lat: d.lat, lng: d.lng, addressText: d.addressText,
    availabilityMode: 'any', paymentMethod: d.paymentMethod, publish: true, professionalId: d.professionalId,
  } });
  expect(r.status).toBe('PUBLISHED');
  const inbox = await api.ok('/requests/inbox?filter=all&pageSize=50', { token: pro.token });
  expect(inbox.items.find((x: any) => x.requestId === r.id)).toMatchObject({ direct: true });
});

it('says when the professional is not taking requests', async () => {
  await api.prisma.professionalProfile.update({ where: { id: pro.professionalId }, data: { acceptingRequests: false } });
  const r = await api.ok(`/rebook/jobs/${jobId}`, { token: customer.token });
  expect(r).toMatchObject({ available: false, bookNow: null, reason: 'This professional is not taking new requests at the moment' });
});

describe('book-again reminders', () => {
  it('a while after a regular service, once, unless already booked again', async () => {
    const { JobsService } = await import('../../src/modules/jobs/jobs.service');
    const jobs = api.app.get(JobsService);
    const cleaning = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'cleaning' } });
    const cleaner = await newProfessional(api, 'Regular Cleaner', 'cleaning');
    const c = await newCustomer(api, 'Regular Customer');
    const mk = async (title: string) => {
      const r = await api.prisma.serviceRequest.create({ data: { customerId: c.id, categoryId: cleaning.id, title, description: 'Cleaning the flat.', city: 'București', lat: 44.43, lng: 26.1, countryCode: 'RO', currency: 'RON', status: 'OFFER_ACCEPTED', targetProfessionalId: cleaner.professionalId,
        offers: { create: { professionalId: cleaner.professionalId, status: 'ACCEPTED', expiresAt: new Date(), revisions: { create: { revision: 1, priceMinor: 20000, currency: 'RON', priceType: 'FIXED', description: 'Cleaning', createdById: c.id } } } } }, include: { offers: { include: { revisions: true } } } });
      const o = r.offers[0];
      return api.prisma.job.create({ data: { requestId: r.id, offerId: o.id, acceptedRevisionId: o.revisions[0].id, customerId: c.id, professionalId: cleaner.professionalId, agreedPriceMinor: 20000, currency: 'RON', priceType: 'FIXED', scope: 'Cleaning', paymentMethod: 'CASH', status: 'COMPLETED', completedAt: new Date(Date.now() - 15 * 864e5) } });
    };
    const j = await mk('Weekly cleaning');
    // Not yet due (completed 10 days ago; cleaning reminds after 14).
    await api.prisma.job.update({ where: { id: j.id }, data: { completedAt: new Date(Date.now() - 10 * 864e5) } });
    await jobs.rebookReminders();
    expect(await api.prisma.notification.count({ where: { userId: c.id, type: 'REBOOK_REMINDER' } })).toBe(0);
    // Due: sent once.
    await api.prisma.job.update({ where: { id: j.id }, data: { completedAt: new Date(Date.now() - 15 * 864e5) } });
    await jobs.rebookReminders();
    await jobs.rebookReminders();
    const n = await api.prisma.notification.findMany({ where: { userId: c.id, type: 'REBOOK_REMINDER' } });
    expect(n).toHaveLength(1);
    expect(n[0].title).toMatch(/Time to book .* again/);
    expect(n[0].body).toMatch(/2 weeks/);
    // Already booked the same service again after the job → no reminder.
    const j2 = await mk('Another cleaning');
    await api.prisma.serviceRequest.create({ data: { customerId: c.id, categoryId: cleaning.id, title: 'New cleaning', description: 'Cleaning again please.', countryCode: 'RO', currency: 'RON', status: 'PUBLISHED' } });
    await jobs.rebookReminders();
    expect(await api.prisma.notification.count({ where: { userId: c.id, type: 'REBOOK_REMINDER' } })).toBe(1);
    expect((await api.prisma.job.findUniqueOrThrow({ where: { id: j2.id } })).rebookRemindedAt).toBeTruthy();
  });
});
