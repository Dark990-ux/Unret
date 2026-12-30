import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/**
 * The free launch (PAYMENT_PROVIDER=none: customers pay professionals directly) and the owner's tools:
 * site settings, message to everyone, changing / hiding / deleting accounts, the requests list.
 */
let api: Api;
let owner: string;
let support: string;
const before = process.env.PAYMENT_PROVIDER;

beforeAll(async () => {
  process.env.PAYMENT_PROVIDER = 'none';
  api = await startApi();
  await api.prisma.siteSetting.deleteMany();
  owner = await api.login('admin@unret.ro');
  const s = await newCustomer(api, 'Support Colleague');
  await api.ok('/admin/team', { token: owner, body: { email: s.email, role: 'SUPPORT' } });
  support = await api.login(s.email, s.password);
});
afterAll(async () => {
  await api.prisma.siteSetting.deleteMany();
  process.env.PAYMENT_PROVIDER = before;
  await api.close();
});

/** A published request from a new customer, sent to everyone near Bucharest. */
async function request(token: string, extra: Record<string, unknown> = {}) {
  const category = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'handyman' } });
  return api.call('/requests', { token, body: {
    categoryId: category.id, title: 'Mount a TV on the wall', description: 'A 55 inch TV on a brick wall, I have the bracket.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, ...extra,
  } });
}

describe('free launch: no payments through UNRET', () => {
  it('the website and app are told that online payments are off', async () => {
    const c = await api.ok('/app/config');
    expect(c).toMatchObject({ onlinePayments: false, notice: null });
    expect(c.company.legalName).toBeTruthy();
  });

  it('paying through UNRET is refused everywhere; cash and transfer work', async () => {
    const customer = await newCustomer(api);
    const pro = await newProfessional(api);
    const refused = await request(customer.token, { paymentMethod: 'PLATFORM' });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.data.message)).toMatch(/not available/);

    const r = await request(customer.token, { professionalId: pro.professionalId });
    expect(r.status).toBe(201);
    const start = new Date(Date.now() + 2 * 864e5);
    const o = await api.ok('/offers', { token: pro.token, body: {
      requestId: r.data.id, priceMinor: 20000, priceType: 'FIXED', description: 'Mount the TV and hide the cables.', materialsIncluded: false,
      proposedStartAt: start.toISOString(), proposedEndAt: new Date(start.getTime() + 3600e3).toISOString(),
    } });
    expect((await api.call(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'PLATFORM' } })).status).toBe(400);
    const job = await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'TRANSFER' } });

    const d = await api.ok(`/jobs/${job.id}`, { token: customer.token });
    expect(d.onlinePayments).toBe(false);
    expect(d.allowedActions).not.toContain('pay_online');
    expect(d.allowedActions).not.toContain('pay_deposit');
    expect((await api.call(`/payments/jobs/${job.id}/method`, { token: customer.token, method: 'PATCH', body: { method: 'PLATFORM' } })).status).toBe(400);
    await api.ok(`/payments/jobs/${job.id}/method`, { token: customer.token, method: 'PATCH', body: { method: 'CASH' } });
    expect((await api.call(`/payments/jobs/${job.id}/coupon`, { token: customer.token, body: { code: 'WELCOME' } })).status).toBe(400);
    expect((await api.call(`/payments/jobs/${job.id}/checkout`, { token: customer.token, body: {} })).status).toBe(400);
  });
});

describe('site settings', () => {
  it('only the owner changes them; a notice and the company details reach everyone', async () => {
    const customer = await newCustomer(api);
    expect((await api.call('/admin/site-settings', { token: customer.token })).status).toBe(403);
    expect((await api.call('/admin/site-settings', { token: support })).status).toBe(403);

    const view = await api.ok('/admin/site-settings', { token: owner });
    expect(view.server).toMatchObject({ payments: 'direct', email: false });

    const bad = await api.call('/admin/site-settings', { token: owner, method: 'PUT', body: { notice: { on: true, text: 'Hi', tone: 'info', link: 'javascript:alert(1)' } } });
    expect(bad.status).toBe(400);

    await api.ok('/admin/site-settings', { token: owner, method: 'PUT', body: {
      notice: { on: true, text: 'Tonight UNRET is being updated.', tone: 'warning', link: '/help' },
      company: { legalName: 'Test Services SRL', cui: 'RO123' },
    } });
    const c = await api.ok('/app/config');
    expect(c.notice).toEqual({ text: 'Tonight UNRET is being updated.', tone: 'warning', link: '/help' });
    expect(c.company).toMatchObject({ legalName: 'Test Services SRL', cui: 'RO123' });
    expect(c.company.address).toBeTruthy(); // unchanged fields keep their value

    const log = await api.prisma.auditLog.findFirst({ where: { action: 'admin.site.settings' }, orderBy: { createdAt: 'desc' } });
    expect(log?.metadata).toMatchObject({ changed: ['notice', 'company'] });

    await api.ok('/admin/site-settings', { token: owner, method: 'PUT', body: { notice: { on: false, text: '', tone: 'info', link: '' } } });
    expect((await api.ok('/app/config')).notice).toBeNull();
  });

  it('the owner can turn the beta label off without touching the server', async () => {
    await api.ok('/admin/site-settings', { token: owner, method: 'PUT', body: { beta: { on: true, city: 'Iași' } } });
    expect(await api.ok('/app/config')).toMatchObject({ beta: true, betaCity: 'Iași' });
    await api.ok('/admin/site-settings', { token: owner, method: 'PUT', body: { beta: { on: false, city: '' } } });
    expect(await api.ok('/app/config')).toMatchObject({ beta: false, betaCity: null });
    await api.prisma.siteSetting.deleteMany({ where: { key: 'beta' } });
  });
});

describe('message to everyone', () => {
  it('reaches the chosen people, is recorded, and cannot be sent twice in a row', async () => {
    await api.prisma.auditLog.deleteMany({ where: { action: 'admin.broadcast' } });
    const pro = await newProfessional(api, 'Broadcast Pro');
    const customer = await newCustomer(api);
    expect((await api.call('/admin/broadcasts', { token: customer.token, body: { audience: 'all', title: 'Hello', body: 'Hello all' } })).status).toBe(403);
    expect((await api.call('/admin/broadcasts', { token: support, body: { audience: 'all', title: 'Hello', body: 'Hello all' } })).status).toBe(403);

    const counts = (await api.ok('/admin/broadcasts', { token: owner })).audiences;
    expect(counts.professionals).toBeGreaterThan(0);
    expect(counts.all).toBeGreaterThanOrEqual(counts.customers + counts.professionals - 1);

    const r = await api.ok('/admin/broadcasts', { token: owner, body: { audience: 'professionals', title: 'UNRET is now in Cluj', body: 'Tell your colleagues!', url: '/search' } });
    expect(r.recipients).toBe(counts.professionals);
    let got: any = null;
    for (let i = 0; i < 50 && !got; i++) {
      got = await api.prisma.notification.findFirst({ where: { userId: pro.id, type: 'ANNOUNCEMENT' } });
      if (!got) await new Promise((res) => setTimeout(res, 100));
    }
    expect(got).toMatchObject({ title: 'UNRET is now in Cluj' });
    expect(await api.prisma.notification.count({ where: { userId: customer.id, type: 'ANNOUNCEMENT' } })).toBe(0);

    const again = await api.call('/admin/broadcasts', { token: owner, body: { audience: 'all', title: 'Again', body: 'Again' } });
    expect(again.status).toBe(400);
    const history = await api.ok('/admin/broadcasts', { token: owner });
    expect(history.sent[0]).toMatchObject({ title: 'UNRET is now in Cluj', audience: 'professionals', recipients: counts.professionals });
    await api.prisma.auditLog.deleteMany({ where: { action: 'admin.broadcast' } });
  });
});

describe('changing an account', () => {
  it('the owner fixes a name and email; the old email stops working, the person is told', async () => {
    const c = await newCustomer(api, 'Typo Nmae');
    const other = await newCustomer(api);
    const body = { name: 'Typo Name', email: `fixed.${Date.now()}@test.unret.ro`, reason: 'Ticket 1012, asked by phone' };
    expect((await api.call(`/admin/users/${c.id}`, { token: support, method: 'PATCH', body })).status).toBe(403);
    expect((await api.call(`/admin/users/${c.id}`, { token: owner, method: 'PATCH', body: { ...body, email: other.email } })).status).toBe(400);
    expect((await api.call(`/admin/users/${c.id}`, { token: owner, method: 'PATCH', body: { name: 'X Y' } })).status).toBe(400); // a reason is required

    const u = await api.ok(`/admin/users/${c.id}`, { token: owner, method: 'PATCH', body });
    expect(u).toMatchObject({ name: 'Typo Name', email: body.email, emailVerifiedAt: null });
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password } })).status).toBe(401);
    expect(await api.login(body.email, c.password)).toBeTruthy();
    expect(await api.prisma.notification.count({ where: { userId: c.id, title: 'Your account details were changed' } })).toBe(1);
    expect(await api.prisma.auditLog.count({ where: { action: 'admin.user.edit', entityId: c.id } })).toBe(1);
  });

  it('hiding a professional takes them out of search until shown again', async () => {
    const pro = await newProfessional(api, 'Hidden Pro');
    expect((await api.call(`/admin/users/${pro.id}/profile-visibility`, { token: owner, body: { hidden: true } })).status).toBe(400); // needs a reason
    expect(await api.ok(`/admin/users/${pro.id}/profile-visibility`, { token: owner, body: { hidden: true, reason: 'Fake portfolio photos' } })).toEqual({ visibility: 'HIDDEN' });
    // Editing the profile does not bring it back on its own.
    const { ProfessionalsService } = await import('../../src/modules/professionals/professionals.service');
    expect(await api.app.get(ProfessionalsService).recomputeVisibility(pro.professionalId)).toBe('HIDDEN');
    const detail = await api.ok(`/admin/users/${pro.id}`, { token: owner });
    expect(detail.professional.adminHiddenReason).toBe('Fake portfolio photos');
    // Shown again: back to what the profile earns on its own (this test profile has no photo yet).
    expect((await api.ok(`/admin/users/${pro.id}/profile-visibility`, { token: owner, body: { hidden: false } })).visibility).not.toBe('HIDDEN');
  });

  it('deleting needs the exact name or email, and no open jobs', async () => {
    const c = await newCustomer(api, 'Leaving Customer');
    expect((await api.call(`/admin/users/${c.id}/delete`, { token: owner, body: { reason: 'Asked by email', confirm: 'someone else' } })).status).toBe(400);
    expect((await api.call(`/admin/users/${c.id}/delete`, { token: support, body: { reason: 'Asked by email', confirm: c.email } })).status).toBe(403);
    const me = await api.ok('/auth/me', { token: owner });
    expect((await api.call(`/admin/users/${me.id}/delete`, { token: owner, body: { reason: 'Test', confirm: 'admin@unret.ro' } })).status).toBe(400);

    expect(await api.ok(`/admin/users/${c.id}/delete`, { token: owner, body: { reason: 'Asked by email', confirm: 'leaving customer' } })).toEqual({ ok: true });
    const u = await api.prisma.user.findUniqueOrThrow({ where: { id: c.id } });
    expect(u.status).toBe('DELETED');
    expect(u.email).not.toBe(c.email);
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password } })).status).toBe(401);
    expect(await api.prisma.auditLog.count({ where: { action: 'admin.user.delete', entityId: c.id } })).toBe(1);
  });

  it('the account page shows the person’s tickets, reviews and confirmations', async () => {
    const c = await newCustomer(api);
    await api.ok('/support/tickets', { token: c.token, body: { kind: 'problem', subject: 'Cannot upload photos', category: 'technical', message: 'The upload button does nothing.' } });
    const d = await api.ok(`/admin/users/${c.id}`, { token: owner });
    expect(d.tickets[0]).toMatchObject({ subject: 'Cannot upload photos' });
    for (const k of ['emailVerifiedAt', 'phoneVerifiedAt', 'reviewsGiven', 'reviewsReceived', 'proJobs', 'disputes']) expect(d).toHaveProperty(k);
  });
});

describe('requests list', () => {
  it('shows requests nobody answered, then moves them once an offer arrives', async () => {
    const customer = await newCustomer(api, 'Waiting Customer');
    const pro = await newProfessional(api);
    const r = (await request(customer.token, { professionalId: pro.professionalId })).data;
    const none = await api.ok(`/admin/requests?state=none&q=${r.id}`, { token: owner });
    expect(none.items[0]).toMatchObject({ id: r.id, offers: 0, customer: { name: 'Waiting Customer' } });
    expect(none.items[0].categoryNames.ro).toBeTruthy();
    expect((await api.call('/admin/requests', { token: customer.token })).status).toBe(403);

    const start = new Date(Date.now() + 2 * 864e5);
    await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 15000, priceType: 'FIXED', description: 'I can do it on Tuesday.', materialsIncluded: false, proposedStartAt: start.toISOString(), proposedEndAt: new Date(start.getTime() + 3600e3).toISOString() } });
    expect((await api.ok(`/admin/requests?state=none&q=${r.id}`, { token: owner })).items).toHaveLength(0);
    expect((await api.ok(`/admin/requests?state=waiting&q=${r.id}`, { token: owner })).items[0]).toMatchObject({ offers: 1 });

    const o = await api.ok('/admin/overview', { token: owner });
    expect(typeof o.unanswered).toBe('number');
    expect(o.failedPayments).toBeNull(); // no payment queues while payments go directly to professionals
  });
});
