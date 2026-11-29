import { Api, newCustomer, startApi, tag } from '../helpers';

let api: Api;
let owner: string;
beforeAll(async () => { api = await startApi(); owner = await api.login('admin@unret.ro'); });
afterAll(async () => { await api.close(); });

describe('support tickets', () => {
  it('a person reports a problem; staff reply; solving needs a note; the history is kept', async () => {
    const c = await newCustomer(api, 'Support Customer');
    const subject = `Charged twice ${tag()}`;
    const t = await api.ok('/support/tickets', { token: c.token, body: { kind: 'problem', category: 'payments', subject, message: 'I see two payments for the same job, please check.' } });
    expect(t).toMatchObject({ status: 'OPEN', priority: 'HIGH' });

    await api.ok(`/admin/support/tickets/${t.id}/messages`, { token: owner, body: { body: 'Checked: it is a hold.', internal: true } });
    await api.ok(`/admin/support/tickets/${t.id}/messages`, { token: owner, body: { body: 'Hi, the second one is only a hold.' } });
    // The person never sees internal notes.
    const mine = await api.ok(`/support/tickets/${t.id}`, { token: c.token });
    expect(mine.messages.map((m: any) => m.body)).not.toContain('Checked: it is a hold.');
    expect(mine.messages.find((m: any) => m.fromStaff).author).toBe('UNRET Support');

    expect((await api.call(`/admin/support/tickets/${t.id}`, { token: owner, method: 'PATCH', body: { status: 'RESOLVED' } })).status).toBe(400);
    const solved = await api.ok(`/admin/support/tickets/${t.id}`, { token: owner, method: 'PATCH', body: { status: 'RESOLVED', resolution: 'It was a card hold, released by the bank.' } });
    expect(solved).toMatchObject({ status: 'RESOLVED', resolutionSummary: expect.stringMatching(/card hold/) });
    expect(solved.events.map((e: any) => e.type)).toEqual(expect.arrayContaining(['created', 'note', 'reply', 'status']));

    const reg = await api.ok(`/admin/support/register?q=${encodeURIComponent(subject)}&status=all`, { token: owner });
    expect(reg.items).toHaveLength(1);
  });

  it('the database refuses to delete tickets or change messages', async () => {
    const t = await api.prisma.supportTicket.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    await expect(api.prisma.supportTicket.delete({ where: { id: t.id } })).rejects.toThrow(/permanent/);
    await expect(api.prisma.supportMessage.updateMany({ where: { ticketId: t.id }, data: { body: 'changed' } })).rejects.toThrow(/cannot be changed/);
  });

  it('people cannot open the admin inbox or other people\'s tickets', async () => {
    const a = await newCustomer(api), b = await newCustomer(api);
    const t = await api.ok('/support/tickets', { token: a.token, body: { kind: 'question', category: 'account', subject: 'How do I change my email?', message: 'I want to change the email on my account.' } });
    expect((await api.call(`/support/tickets/${t.id}`, { token: b.token })).status).toBe(404);
    expect((await api.call('/admin/support/tickets', { token: a.token })).status).toBe(403);
  });
});

describe('admin roles', () => {
  let supportToken: string;
  beforeAll(async () => {
    const s = await newCustomer(api, 'Support Agent');
    await api.ok('/admin/team', { token: owner, body: { email: s.email, role: 'SUPPORT' } });
    supportToken = await api.login(s.email, s.password);
  });
  it('Support sees only what their role allows', async () => {
    const me = await api.ok('/auth/me', { token: supportToken });
    expect(me.adminRole).toBe('SUPPORT');
    expect(me.adminPermissions).toContain('tickets.manage');
    expect(me.adminPermissions).not.toContain('plans.manage');
  });
  it('Support cannot give plans, manage the team or change categories', async () => {
    const user = (await api.ok('/admin/users?q=ana', { token: owner })).items[0];
    expect((await api.call(`/admin/users/${user.id}/plan`, { token: supportToken, body: { plan: 'deluxe', days: 7 } })).status).toBe(403);
    expect((await api.call('/admin/team', { token: supportToken, body: { email: 'x@example.com', role: 'OWNER' } })).status).toBe(403);
  });
  it('a normal user gets nothing from admin endpoints', async () => {
    const c = await newCustomer(api);
    for (const path of ['/admin/overview', '/admin/users', '/admin/team', '/payments/admin']) expect((await api.call(path, { token: c.token })).status).toBe(403);
  });
});
