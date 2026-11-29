import { Api, newCustomer, startApi } from '../helpers';

let api: Api;
let owner: string;
beforeAll(async () => { api = await startApi(); owner = await api.login('admin@unret.ro'); });
afterAll(async () => { await api.close(); });

describe('GDPR: download my data', () => {
  it('contains my data, never secrets or staff-only notes', async () => {
    const c = await newCustomer(api, 'Export Person');
    const t = await api.ok('/support/tickets', { token: c.token, body: { kind: 'question', category: 'account', subject: 'Question about my data', message: 'What data do you keep about me?' } });
    await api.ok(`/admin/support/tickets/${t.id}/messages`, { token: owner, body: { body: 'STAFF-ONLY NOTE', internal: true } });
    await api.ok(`/admin/support/tickets/${t.id}/messages`, { token: owner, body: { body: 'Hi! You can download everything from Settings.' } });

    const r = await api.call('/users/me/export', { token: c.token });
    expect(r.status).toBe(200);
    const text = JSON.stringify(r.data);
    expect(r.data.format).toBe('unret-export-v2');
    expect(r.data.data).toMatchObject({ name: 'Export Person', email: c.email });
    expect(r.data.data.supportTickets[0].messages.map((m: any) => m.body)).toContain('Hi! You can download everything from Settings.');
    // Never in the file:
    expect(text).not.toMatch(/passwordHash|mfaSecret|ibanEncrypted/);
    expect(text).not.toContain('STAFF-ONLY NOTE');
    expect(text).not.toMatch(/assigneeId|resolvedById/);
  });
  it('needs a login, and every export is written to the audit log', async () => {
    expect((await api.call('/users/me/export')).status).toBe(401);
    const c = await newCustomer(api);
    await api.ok('/users/me/export', { token: c.token });
    expect(await api.prisma.auditLog.count({ where: { actorId: c.id, action: 'user.data_export' } })).toBe(1);
  });
});

describe('push notifications after signing out', () => {
  it('a phone removed at sign-out no longer receives the person\'s notifications; nobody can remove someone else\'s phone', async () => {
    const a = await newCustomer(api), b = await newCustomer(api);
    const token = `ExponentPushToken[test-${Date.now()}]`;
    await api.ok('/notifications/devices', { token: a.token, body: { token, platform: 'android' } });
    // Someone else cannot unregister it…
    await api.call(`/notifications/devices/${encodeURIComponent(token)}`, { token: b.token, method: 'DELETE' });
    expect(await api.prisma.pushDevice.count({ where: { token, userId: a.id } })).toBe(1);
    // …the owner can (the app does this before signing out).
    await api.ok(`/notifications/devices/${encodeURIComponent(token)}`, { token: a.token, method: 'DELETE' });
    expect(await api.prisma.pushDevice.count({ where: { token } })).toBe(0);
  });
});
