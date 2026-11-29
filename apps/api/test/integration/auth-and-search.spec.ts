import { Api, DEMO_PASSWORD, newCustomer, startApi } from '../helpers';

let api: Api;
beforeAll(async () => { api = await startApi(); });
afterAll(async () => { await api.close(); });

describe('accounts', () => {
  it('register, then see my account', async () => {
    const c = await newCustomer(api, 'Maria Test');
    const me = await api.ok('/auth/me', { token: c.token });
    expect(me).toMatchObject({ name: 'Maria Test', email: c.email, role: 'USER', adminRole: null });
  });
  it('the same email cannot register twice', async () => {
    const c = await newCustomer(api);
    const r = await api.call('/auth/register', { body: { name: 'Again', email: c.email, password: 'Another-password-1', countryCode: 'RO', acceptTerms: true } });
    expect(r.status).toBe(409);
  });
  it('wrong password is refused, right one works', async () => {
    expect((await api.call('/auth/login', { body: { identifier: 'ana.popescu@example.com', password: 'wrong-password' } })).status).toBe(401);
    expect(await api.login('ana.popescu@example.com', DEMO_PASSWORD)).toEqual(expect.any(String));
  });
  it('"forgot password" answers the same for unknown emails (nobody can find out who has an account)', async () => {
    const a = await api.call('/auth/password/forgot', { body: { email: 'nobody@nowhere.example' } });
    expect(a.status).toBe(201);
    expect(a.data).toEqual({ ok: true });
  });
  it('private pages need a login', async () => {
    expect((await api.call('/auth/me')).status).toBe(401);
    expect((await api.call('/jobs')).status).toBe(401);
  });
});

describe('finding professionals', () => {
  it('lists professionals', async () => {
    const r = await api.ok('/professionals?pageSize=10&locale=ro');
    expect(r.total).toBeGreaterThan(5);
  });
  it('"Other service" searches everyone by the words typed', async () => {
    const all = await api.ok('/professionals?category=other&pageSize=50');
    const piano = await api.ok('/professionals?category=other&q=pian&pageSize=50');
    expect(piano.total).toBeGreaterThan(0);
    expect(piano.total).toBeLessThan(all.total);
    expect(piano.items[0].mainService).toMatch(/pian/i);
  });
  it('words without diacritics and in English find Romanian profiles', async () => {
    expect((await api.ok('/professionals?q=instalatii')).items.length).toBeGreaterThan(0);
    expect((await api.ok('/professionals?q=chimney%20sweep')).items.length).toBeGreaterThan(0);
  });
  it('nonsense finds nobody', async () => expect((await api.ok('/professionals?q=zzzqqq')).total).toBe(0));
  it('a public profile opens', async () => {
    const first = (await api.ok('/professionals?pageSize=1')).items[0];
    const p = await api.ok(`/professionals/${first.id}?locale=en`);
    expect(p).toMatchObject({ id: first.id, displayName: expect.any(String) });
    expect(Array.isArray(p.services)).toBe(true);
  });
});
