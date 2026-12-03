import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/**
 * The main path of UNRET, with fresh accounts: a customer asks a professional, gets an offer,
 * accepts it, the job happens, payment is confirmed — and if nobody confirms, reminders follow.
 */
let api: Api;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let admin: string;
let requestId: string, offerId: string, jobId: string;

beforeAll(async () => {
  api = await startApi();
  customer = await newCustomer(api, 'Flow Customer');
  pro = await newProfessional(api, 'Flow Handyman');
  admin = await api.login('admin@unret.ro');
});
afterAll(async () => { await api.close(); });

it('regulated services (e.g. electrical) cannot go to someone without a verified qualification', async () => {
  const electrician = await newProfessional(api, 'Unqualified Electrician', 'electrical');
  const r = await api.call('/requests', { token: customer.token, body: {
    categoryId: electrician.categoryId, title: 'Replace the electrical panel', description: 'The old panel keeps tripping, it needs replacing.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, publish: true, professionalId: electrician.professionalId,
  } });
  expect(r.status).toBe(400);
  expect(r.data.message).toMatch(/qualification/);
});

it('the customer sends a request directly to the professional', async () => {
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Mount 3 shelves in the kitchen', description: 'Three wooden shelves to mount on a concrete wall; I have the brackets.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  requestId = r.id;
  expect(r.status).toBe('PUBLISHED');
  const inbox = await api.ok('/requests/inbox?filter=all&pageSize=50', { token: pro.token });
  expect(inbox.items.find((x: any) => x.requestId === requestId)).toMatchObject({ direct: true });
});

it('the professional sends an offer with a date', async () => {
  const start = new Date(Date.now() + 2 * 864e5);
  const o = await api.ok('/offers', { token: pro.token, body: {
    requestId, priceMinor: 30000, priceType: 'FIXED', description: 'Mount 3 shelves, level them, clean up after.', materialsIncluded: false,
    proposedStartAt: start.toISOString(), proposedEndAt: new Date(start.getTime() + 2 * 3600e3).toISOString(),
  } });
  offerId = o.id;
  const forRequest = await api.ok(`/offers/request/${requestId}`, { token: customer.token });
  expect(forRequest.some((x: any) => x.id === offerId)).toBe(true);
});

it('another customer cannot accept it', async () => {
  const other = await newCustomer(api);
  expect((await api.call(`/offers/${offerId}/accept`, { token: other.token, body: { revision: 1 } })).status).toBeGreaterThanOrEqual(403);
});

it('the customer accepts → a scheduled job', async () => {
  const job = await api.ok(`/offers/${offerId}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } });
  jobId = job.id;
  const d = await api.ok(`/jobs/${jobId}`, { token: pro.token });
  expect(d).toMatchObject({ status: 'SCHEDULED', agreedPriceMinor: 30000, paymentMethod: 'CASH', viewerRole: 'professional' });
  expect(d.paymentCheck).toBeNull();
});

it('after the job time, nobody confirmed the payment → both get reminder 1, then reminder 2, then the admins get a form', async () => {
  // Move the job into the past instead of waiting.
  await api.prisma.job.update({ where: { id: jobId }, data: { scheduledStartAt: new Date(Date.now() - 6 * 3600e3), scheduledEndAt: new Date(Date.now() - 3 * 3600e3) } });
  await api.ok('/payments/admin/follow-up/run', { token: admin, method: 'POST' });
  let d = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(d.paymentCheck).toMatchObject({ stage: 1, mine: 'mark_paid', waitingFor: { customer: 'mark_paid', professional: 'confirm' } });
  const reminders = async (token: string) => (await api.ok('/notifications?pageSize=50', { token })).items.filter((n: any) => n.type === 'PAYMENT_REMINDER' && n.data?.jobId === jobId);
  expect(await reminders(customer.token)).toHaveLength(1);
  expect(await reminders(pro.token)).toHaveLength(1);

  // Running again right away does not send more.
  await api.ok('/payments/admin/follow-up/run', { token: admin, method: 'POST' });
  expect(await reminders(customer.token)).toHaveLength(1);

  // 24 hours later → reminder 2; another 24 hours → the UNRET team.
  const back = (h: number) => api.prisma.$executeRawUnsafe(`update "Job" set "paymentReminder1At"="paymentReminder1At"-interval '${h} hours', "paymentReminder2At"="paymentReminder2At"-interval '${h} hours' where id='${jobId}'`);
  await back(25); await api.ok('/payments/admin/follow-up/run', { token: admin, method: 'POST' });
  expect(await reminders(customer.token)).toHaveLength(2);
  await back(25); await api.ok('/payments/admin/follow-up/run', { token: admin, method: 'POST' });
  d = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(d.paymentCheck).toMatchObject({ stage: 3 });
  const job = await api.prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const ticket = await api.ok(`/admin/support/tickets/${job.paymentTicketId}`, { token: admin });
  expect(ticket).toMatchObject({ kind: 'automatic', category: 'payments', priority: 'HIGH' });
  expect(ticket.messages[0].body).toMatch(/Payment not confirmed[\s\S]*Flow Customer/);
});

it('the customer says "I paid", the professional confirms → paid, and the admins\' case closes itself', async () => {
  await api.ok(`/payments/jobs/${jobId}/mark-paid`, { token: customer.token, body: { note: 'Paid in cash at the door' } });
  await api.ok(`/payments/jobs/${jobId}/confirm`, { token: pro.token, body: {} });
  const d = await api.ok(`/jobs/${jobId}`, { token: customer.token });
  expect(d.paymentState).toBe('paid');
  expect(d.paymentCheck).toBeNull();
  const job = await api.prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const ticket = await api.ok(`/admin/support/tickets/${job.paymentTicketId}`, { token: admin });
  expect(ticket.status).toBe('RESOLVED');
});

it('only the professional can confirm receiving money', async () => {
  expect((await api.call(`/payments/jobs/${jobId}/confirm`, { token: customer.token, body: {} })).status).toBe(403);
});

it('the professional\'s Home shows the money earned this month', async () => {
  const d = await api.ok('/professionals/me/dashboard', { token: pro.token });
  expect(d.earnings.thisMonthMinor).toBeGreaterThanOrEqual(30000);
  expect(d.offers30d).toMatchObject({ sent: 1, won: 1, winRate: 100 });
});
