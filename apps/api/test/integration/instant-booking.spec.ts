import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** "Book now": a fixed-price service booked straight into a free slot, without the offers stage. */
let api: Api;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let other: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
const where = { city: 'București', lat: 44.43, lng: 26.1, addressText: 'Str. Exemplu 1' };

beforeAll(async () => {
  api = await startApi();
  customer = await newCustomer(api, 'Booking Customer');
  other = await newCustomer(api, 'Second Customer');
  pro = await newProfessional(api, 'Booking Handyman');
});
afterAll(async () => { await api.close(); });

const service = (extra: object) => ({ services: [{ categoryId: pro.categoryId, pricingType: 'FIXED', indicativePriceMinor: 15000, description: 'Mount a TV on the wall (bracket not included).', isPrimary: true, ...extra }] });

it('needs a fixed price and a duration', async () => {
  const r = await api.call('/professionals/me/services', { method: 'PUT', token: pro.token, body: service({ instantBook: true }) });
  expect(r.status).toBe(400);
  const r2 = await api.call('/professionals/me/services', { method: 'PUT', token: pro.token, body: { services: [{ categoryId: pro.categoryId, pricingType: 'ON_REQUEST', instantBook: true, durationMinutes: 60 }] } });
  expect(r2.status).toBe(400);
  // Not switched on yet → no slots.
  expect((await api.call(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`)).status).toBe(404);
});

let slots: { startsAt: string; endsAt: string }[];
it('the professional switches on "Book now"; free slots appear on the profile', async () => {
  await api.ok('/professionals/me/services', { method: 'PUT', token: pro.token, body: service({ instantBook: true, durationMinutes: 90 }) });
  // Test pros have no photo, so saving re-hides the profile; a real complete profile stays public.
  await api.prisma.professionalProfile.update({ where: { id: pro.professionalId }, data: { visibility: 'PUBLIC' } });
  const p = await api.ok(`/professionals/${pro.professionalId}`);
  expect(p.services[0]).toMatchObject({ instantBook: true, durationMinutes: 90, indicativePriceMinor: 15000 });
  const s = await api.ok(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`);
  expect(s).toMatchObject({ priceMinor: 15000, durationMinutes: 90 });
  slots = s.days.flatMap((d: any) => d.slots);
  expect(slots.length).toBeGreaterThan(10);
  // Never earlier than the lead time.
  expect(new Date(slots[0].startsAt).getTime()).toBeGreaterThan(Date.now() + 2.9 * 3600e3);
  expect(new Date(slots[0].endsAt).getTime() - new Date(slots[0].startsAt).getTime()).toBe(90 * 60e3);
});

// A slot whose neighbour starts 30 minutes later (so an overlapping slot exists), whatever the time of day.
const pick = () => slots.findIndex((x, i) => i >= 5 && slots[i + 1] && new Date(slots[i + 1].startsAt).getTime() - new Date(x.startsAt).getTime() === 30 * 60e3);

let jobId: string;
it('the customer books a slot: the job is scheduled right away at the listed price', async () => {
  const job = await api.ok('/bookings', { token: customer.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: slots[pick()].startsAt, ...where, note: 'TV 55 inch, concrete wall', paymentMethod: 'CASH' } });
  jobId = job.id;
  expect(job).toMatchObject({ status: 'SCHEDULED', agreedPriceMinor: 15000, priceType: 'FIXED', paymentMethod: 'CASH' });
  expect(new Date(job.scheduledStartAt).toISOString()).toBe(slots[pick()].startsAt);
  const detail = await api.ok(`/jobs/${jobId}`, { token: pro.token });
  expect(detail.status).toBe('SCHEDULED');
  const req = await api.prisma.serviceRequest.findUniqueOrThrow({ where: { id: job.requestId } });
  expect(req).toMatchObject({ instantBooking: true, status: 'OFFER_ACCEPTED', targetProfessionalId: pro.professionalId });
  const n = await api.prisma.notification.findFirst({ where: { userId: (await api.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.professionalId } })).userId, data: { path: ['jobId'], equals: jobId } } });
  expect(n?.title).toMatch(/New booking/);
});

it('the same slot cannot be booked twice, and it disappears from the free slots', async () => {
  const r = await api.call('/bookings', { token: other.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: slots[pick()].startsAt, ...where, paymentMethod: 'CASH' } });
  expect(r.status).toBe(400);
  // An overlapping slot (30 minutes later) is also gone.
  const s = await api.ok(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`);
  const starts = s.days.flatMap((d: any) => d.slots.map((x: any) => x.startsAt));
  expect(starts).not.toContain(slots[pick()].startsAt);
  const overlapping = new Date(new Date(slots[pick()].startsAt).getTime() + 30 * 60e3).toISOString();
  expect(starts).not.toContain(overlapping);
});

it('refuses times that are not free slots, too soon, or too far away', async () => {
  const odd = new Date(new Date(slots[20].startsAt).getTime() + 10 * 60e3).toISOString();
  expect((await api.call('/bookings', { token: other.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: odd, ...where, paymentMethod: 'CASH' } })).status).toBe(400);
  const soon = new Date(Date.now() + 3600e3).toISOString();
  expect((await api.call('/bookings', { token: other.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: soon, ...where, paymentMethod: 'CASH' } })).status).toBe(400);
  const far = { city: 'Cluj-Napoca', lat: 46.77, lng: 23.59 };
  const r = await api.call('/bookings', { token: other.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: slots[30].startsAt, ...far, paymentMethod: 'CASH' } });
  expect(r.status).toBe(400);
  expect(r.data.message).toMatch(/outside the area/);
});

it('a professional cannot book themselves', async () => {
  const r = await api.call('/bookings', { token: pro.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: slots[40].startsAt, ...where, paymentMethod: 'CASH' } });
  expect(r.status).toBe(400);
});

it('cancelling frees the slot again', async () => {
  await api.ok(`/jobs/${jobId}/cancel`, { token: customer.token, body: { reason: 'Plans changed' } });
  const s = await api.ok(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`);
  expect(s.days.flatMap((d: any) => d.slots.map((x: any) => x.startsAt))).toContain(slots[pick()].startsAt);
});

it('the professional can decline a new booking for free within 2 hours', async () => {
  const s = await api.ok(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`);
  const start = s.days.flatMap((d: any) => d.slots)[12].startsAt;
  const job = await api.ok('/bookings', { token: customer.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: start, ...where, paymentMethod: 'CASH' } });
  expect((await api.ok(`/jobs/${job.id}`, { token: pro.token })).allowedActions).toContain('decline_booking');
  expect((await api.call(`/jobs/${job.id}/decline-booking`, { token: customer.token, body: {} })).status).toBe(403);
  const d = await api.ok(`/jobs/${job.id}/decline-booking`, { token: pro.token, body: { reason: 'Sick today' } });
  expect(d.status).toBe('CANCELLED');
  // The time is free again, the customer is told, and it does not count against the professional.
  const again = await api.ok(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`);
  expect(again.days.flatMap((x: any) => x.slots.map((y: any) => y.startsAt))).toContain(start);
  const n = await api.prisma.notification.findFirst({ where: { userId: customer.id, type: 'JOB_CANCELLED' }, orderBy: { createdAt: 'desc' } });
  expect(n?.title).toMatch(/can't take your booking/);
  expect(await api.prisma.jobEvent.count({ where: { type: 'CANCELLED_BY_PROFESSIONAL', job: { professionalId: pro.professionalId } } })).toBe(0);
});

it('after 2 hours, or for normal jobs, declining is not possible', async () => {
  const s = await api.ok(`/bookings/slots?professionalId=${pro.professionalId}&categoryId=${pro.categoryId}`);
  const job = await api.ok('/bookings', { token: other.token, body: { professionalId: pro.professionalId, categoryId: pro.categoryId, startsAt: s.days.flatMap((d: any) => d.slots)[20].startsAt, ...where, paymentMethod: 'CASH' } });
  await api.prisma.job.update({ where: { id: job.id }, data: { createdAt: new Date(Date.now() - 3 * 3600e3) } });
  expect((await api.ok(`/jobs/${job.id}`, { token: pro.token })).allowedActions).not.toContain('decline_booking');
  const r = await api.call(`/jobs/${job.id}/decline-booking`, { token: pro.token, body: {} });
  expect(r.status).toBe(400);
});
