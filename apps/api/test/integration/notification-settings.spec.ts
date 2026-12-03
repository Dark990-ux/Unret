import { Api, newCustomer, newProfessional, startApi } from '../helpers';

let api: Api;
beforeAll(async () => { api = await startApi(); });
afterAll(async () => { await api.close(); });

const types = async (token: string) => (await api.ok<{ type: string }[]>('/notifications/preferences', { token })).map((p) => p.type);

describe('notification settings', () => {
  it('customers see only the notifications they can get', async () => {
    const c = await newCustomer(api);
    const t = await types(c.token);
    expect(t).toContain('NEW_OFFER');
    expect(t).not.toContain('ERROR_ALERT');
    expect(t).not.toContain('NEW_MATCHING_REQUEST');
  });
  it('professionals also see request notifications, but not error alerts', async () => {
    const p = await newProfessional(api);
    const t = await types(p.token);
    expect(t).toContain('NEW_MATCHING_REQUEST');
    expect(t).not.toContain('ERROR_ALERT');
  });
  it('administrators see error alerts', async () => {
    expect(await types(await api.login('admin@unret.ro'))).toContain('ERROR_ALERT');
  });
});
