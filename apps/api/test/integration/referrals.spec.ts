import { Api, newCustomer, newProfessional, startApi, tag } from '../helpers';

/** "Invite a colleague": both get a free month of Standard when the invited professional completes their first job. */
let api: Api;
let inviter: Awaited<ReturnType<typeof newProfessional>>;
let code: string;

beforeAll(async () => {
  api = await startApi();
  inviter = await newProfessional(api, 'Inviting Pro');
});
afterAll(async () => { await api.close(); });

/** A new professional who signs up with a code. */
async function invitedPro(referralCode?: string) {
  const email = `invited.${tag()}@test.unret.ro`;
  const r = await api.ok<{ accessToken: string }>('/auth/register', { body: { name: 'Maria Invited', email, password: 'Test-password-2026', countryCode: 'RO', preferredLanguage: 'en', acceptTerms: true, referralCode } });
  const me = await api.ok('/auth/me', { token: r.accessToken });
  const category = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'handyman' } });
  const p = await api.ok('/professionals/onboard', { token: r.accessToken, body: { accountType: 'INDIVIDUAL', businessName: `Maria ${tag()}`, categoryIds: [category.id], city: 'București', lat: 44.43, lng: 26.1, serviceRadiusKm: 30 } });
  await api.prisma.professionalProfile.update({ where: { id: p.id }, data: { visibility: 'PUBLIC', acceptingRequests: true } });
  const token = await api.login(email, 'Test-password-2026');
  return { token, userId: me.id as string, professionalId: p.id as string, categoryId: category.id };
}

/** A job done by `pro` for `customerToken`, confirmed by both. */
async function completeJob(pro: { token: string; professionalId: string; categoryId: string }, customerToken: string) {
  const r = await api.ok('/requests', { token: customerToken, body: { categoryId: pro.categoryId, title: 'Hang two pictures', description: 'Two frames on a brick wall in the hallway.', serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 8000, priceType: 'FIXED', description: 'Hang the pictures, level them.', materialsIncluded: true } });
  const job = await api.ok(`/offers/${o.id}/accept`, { token: customerToken, body: { revision: 1, paymentMethod: 'CASH' } });
  await api.ok(`/jobs/${job.id}/start`, { token: pro.token, body: {} });
  await api.ok(`/jobs/${job.id}/confirm-completion`, { token: pro.token, body: {} });
  await api.ok(`/jobs/${job.id}/confirm-completion`, { token: customerToken, body: {} });
}
const plan = async (pid: string) => (await api.prisma.professionalSubscription.findFirst({ where: { professionalId: pid, status: 'ACTIVE' }, include: { plan: true } }))?.plan.code ?? 'free';

it('each professional has a code and a link; the code can be checked publicly', async () => {
  const mine = await api.ok('/referrals/mine', { token: inviter.token });
  code = mine.code;
  expect(code).toMatch(/^[A-Z]+-[A-Z2-9]{4}$/);
  expect(mine.link).toMatch(new RegExp(`/r/${code}$`));
  expect(await api.ok(`/referrals/code/${code.toLowerCase()}`)).toMatchObject({ valid: true, inviter: expect.any(String) });
  expect(await api.ok('/referrals/code/NOPE-0000')).toEqual({ valid: false });
  // Same code every time.
  expect((await api.ok('/referrals/mine', { token: inviter.token })).code).toBe(code);
});

it('a wrong code never blocks signing up', async () => {
  const p = await invitedPro('WRONG-CODE');
  expect(await api.prisma.referral.count({ where: { refereeUserId: p.userId } })).toBe(0);
});

it('no reward for a job done for the inviter; a real customer\'s job rewards both', async () => {
  const p = await invitedPro(code);
  let mine = await api.ok('/referrals/mine', { token: inviter.token });
  expect(mine.invited[0]).toMatchObject({ firstName: 'Maria', status: 'PENDING' });
  // The inviter hires the invited pro themselves: does not count.
  await completeJob(p, inviter.token);
  expect((await api.prisma.referral.findUniqueOrThrow({ where: { refereeUserId: p.userId } })).status).toBe('PENDING');
  // A real customer.
  const c = await newCustomer(api, 'Real Customer');
  await completeJob(p, c.token);
  mine = await api.ok('/referrals/mine', { token: inviter.token });
  expect(mine).toMatchObject({ joined: 1, rewarded: 1 });
  expect(await plan(p.professionalId)).toBe('standard');
  expect(await plan(inviter.professionalId)).toBe('standard');
  // Only once.
  await completeJob(p, c.token);
  expect(await api.prisma.professionalSubscription.count({ where: { professionalId: p.professionalId, provider: 'referral' } })).toBe(1);
});

it('a second reward extends a free plan; on a card plan it waits until the plan ends', async () => {
  const before = (await api.prisma.professionalSubscription.findFirstOrThrow({ where: { professionalId: inviter.professionalId, status: 'ACTIVE' } })).currentPeriodEnd.getTime();
  const p2 = await invitedPro(code);
  await completeJob(p2, (await newCustomer(api)).token);
  const after = (await api.prisma.professionalSubscription.findFirstOrThrow({ where: { professionalId: inviter.professionalId, status: 'ACTIVE' } })).currentPeriodEnd.getTime();
  expect(Math.round((after - before) / 864e5)).toBe(30);
  // Pretend the inviter pays by card now: the next free month is kept as a credit…
  await api.prisma.professionalSubscription.updateMany({ where: { professionalId: inviter.professionalId, status: 'ACTIVE' }, data: { provider: 'stripe', providerRef: `sub_${tag()}` } });
  const p3 = await invitedPro(code);
  await completeJob(p3, (await newCustomer(api)).token);
  expect((await api.prisma.professionalProfile.findUniqueOrThrow({ where: { id: inviter.professionalId } })).freeMonthCredits).toBe(1);
  // …and used when the card plan ends.
  const { ReferralsService } = await import('../../src/modules/referrals/referrals.module');
  await api.prisma.professionalSubscription.updateMany({ where: { professionalId: inviter.professionalId, status: 'ACTIVE' }, data: { status: 'EXPIRED' } });
  expect(await api.app.get(ReferralsService).useCredit(inviter.professionalId)).toBe(true);
  expect(await plan(inviter.professionalId)).toBe('standard');
  expect((await api.prisma.professionalProfile.findUniqueOrThrow({ where: { id: inviter.professionalId } })).freeMonthCredits).toBe(0);
});

it('invitations expire after 90 days without a completed job', async () => {
  const p = await invitedPro(code);
  await api.prisma.referral.update({ where: { refereeUserId: p.userId }, data: { createdAt: new Date(Date.now() - 91 * 864e5) } });
  await completeJob(p, (await newCustomer(api)).token);
  expect((await api.prisma.referral.findUniqueOrThrow({ where: { refereeUserId: p.userId } })).status).toBe('EXPIRED');
  expect(await plan(p.professionalId)).toBe('free');
});
