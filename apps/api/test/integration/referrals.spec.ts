import { Api, newCustomer, newProfessional, startApi, tag } from '../helpers';

/** "Invite a colleague": the inviter sees who joined and who completed a first job. There is no reward. */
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

it('a job done for the inviter does not count; a real customer\'s job marks the first job, once', async () => {
  const p = await invitedPro(code);
  let mine = await api.ok('/referrals/mine', { token: inviter.token });
  expect(mine.invited[0]).toMatchObject({ firstName: 'Maria', status: 'PENDING' });
  expect(await api.prisma.notification.count({ where: { userId: inviter.id, type: 'REFERRAL_UPDATED' } })).toBeGreaterThan(0);
  // The inviter hires the invited pro themselves: does not count.
  await completeJob(p, inviter.token);
  expect((await api.prisma.referral.findUniqueOrThrow({ where: { refereeUserId: p.userId } })).status).toBe('PENDING');
  // A real customer.
  const c = await newCustomer(api, 'Real Customer');
  await completeJob(p, c.token);
  mine = await api.ok('/referrals/mine', { token: inviter.token });
  expect(mine).toMatchObject({ joined: 1, working: 1 });
  expect(mine.invited[0]).toMatchObject({ status: 'WORKING', firstJobAt: expect.any(String) });
  expect(mine).not.toHaveProperty('rules');
  const notes = () => api.prisma.notification.count({ where: { userId: inviter.id, type: 'REFERRAL_UPDATED', title: { contains: 'first job' } } });
  expect(await notes()).toBe(1);
  // Only once.
  await completeJob(p, c.token);
  expect(await notes()).toBe(1);
});
