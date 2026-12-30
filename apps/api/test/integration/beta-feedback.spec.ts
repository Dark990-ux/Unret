import { Api, newCustomer, startApi } from '../helpers';

/** Beta: the "Send feedback" button and the public beta settings. */
let api: Api;
let owner: string;
beforeAll(async () => { process.env.BETA_MODE = 'on'; process.env.BETA_CITY = 'Cluj-Napoca'; api = await startApi(); owner = await api.login('admin@unret.ro'); });
afterAll(async () => { delete process.env.BETA_MODE; delete process.env.BETA_CITY; await api.close(); });

it('tells the website and app that this is a beta, and for which city', async () => {
  expect(await api.ok('/app/config')).toMatchObject({ beta: true, betaCity: 'Cluj-Napoca', notice: null });
  process.env.BETA_MODE = 'off';
  expect(await api.ok('/app/config')).toMatchObject({ beta: false, betaCity: null });
  process.env.BETA_MODE = 'on';
});

it('feedback from a member reaches the support inbox, linked to the account and the page', async () => {
  const c = await newCustomer(api, 'Beta Tester');
  const r = await api.ok('/support/feedback', { token: c.token, body: { mood: 'bad', message: 'Nu găsesc unde schimb ora programării.', pageUrl: '/jobs/123', platform: 'android' } });
  const t = await api.prisma.supportTicket.findFirstOrThrow({ where: { number: r.number }, include: { messages: true } });
  expect(t).toMatchObject({ kind: 'feedback', userId: c.id, category: 'technical', pageUrl: '/jobs/123' });
  expect(t.subject).toContain('😟');
  expect(t.messages[0].body).toContain('android');
  // Staff find it by its kind.
  const list = await api.ok('/admin/support/register?kind=feedback', { token: owner });
  expect(JSON.stringify(list)).toContain('Nu găsesc unde schimb ora');
});

it('visitors can send feedback too; bots and empty messages are not accepted', async () => {
  const r = await api.ok('/support/feedback', { body: { mood: 'good', message: 'Arată foarte bine!', email: 'vizitator@example.com' } });
  const t = await api.prisma.supportTicket.findFirstOrThrow({ where: { number: r.number } });
  expect(t).toMatchObject({ kind: 'feedback', userId: null, email: 'vizitator@example.com', priority: 'LOW' });
  expect((await api.call('/support/feedback', { body: { mood: 'good', message: '' } })).status).toBe(400);
  expect((await api.call('/support/feedback', { body: { mood: 'great', message: 'hello there' } })).status).toBe(400);
  const before = await api.prisma.supportTicket.count();
  await api.ok('/support/feedback', { body: { mood: 'good', message: 'spam spam', website: 'http://spam' } });
  expect(await api.prisma.supportTicket.count()).toBe(before);
});

it('the beta scorecard has every number with its target, and counts feedback by mood', async () => {
  const r = await api.ok('/admin/beta-scorecard?days=30', { token: owner });
  expect(r.metrics.map((m: any) => m.id)).toEqual(['offer24h', 'firstOffer', 'hired', 'rating', 'repeat', 'prosWeekly']);
  for (const m of r.metrics) expect(m.target).toBeGreaterThan(0);
  expect(r.feedback.bad).toBeGreaterThanOrEqual(1);
  expect(r.feedback.good).toBeGreaterThanOrEqual(1);
  const c = await newCustomer(api);
  expect((await api.call('/admin/beta-scorecard', { token: c.token })).status).toBe(403);
});
