import { Api, DEMO_PASSWORD, newCustomer, startApi } from '../helpers';

let api: Api;
let base: string;
beforeAll(async () => {
  api = await startApi();
  base = (await api.app.getUrl()).replace('[::1]', '127.0.0.1') + '/api/v1';
});
afterAll(async () => { await api.close(); });

const post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const WEB = { 'x-session': 'cookie' };
const cookieOf = (r: Response) => /unret_session=([^;]*)/.exec(r.headers.get('set-cookie') ?? '')?.[1];

describe('website session cookie', () => {
  it('the website gets the session key only in an HttpOnly cookie; the app still gets it in the answer', async () => {
    const web = await post('/auth/login', { identifier: 'ana.popescu@example.com', password: DEMO_PASSWORD }, WEB);
    const body = await web.json();
    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.refreshToken).toBeUndefined();
    const set = web.headers.get('set-cookie')!;
    expect(set).toMatch(/unret_session=.+; Max-Age=\d+; Path=\/api\/v1\/auth; Expires=.+; HttpOnly; SameSite=Strict/);

    const app = await (await post('/auth/login', { identifier: 'ana.popescu@example.com', password: DEMO_PASSWORD })).json();
    expect(app.refreshToken).toEqual(expect.any(String));
  });

  it('refresh and sign-out work with the cookie, and only with the website header', async () => {
    const c = await newCustomer(api);
    const login = await post('/auth/login', { identifier: c.email, password: c.password }, WEB);
    expect(login.status).toBe(200);
    const key = cookieOf(login)!;
    // Without the header (e.g. a form on another site) the cookie is not accepted.
    expect((await post('/auth/refresh', {}, { cookie: `unret_session=${key}` })).status).toBe(401);
    const r = await post('/auth/refresh', {}, { ...WEB, cookie: `unret_session=${key}` });
    expect(r.status).toBe(200);
    const next = cookieOf(r)!;
    expect(next).toBeTruthy();
    expect(next).not.toBe(key);
    const out = await post('/auth/logout', {}, { ...WEB, cookie: `unret_session=${next}` });
    expect(out.headers.get('set-cookie')).toMatch(/unret_session=;/);
    expect((await post('/auth/refresh', {}, { ...WEB, cookie: `unret_session=${next}` })).status).toBe(401);
  });

  it('two tabs refreshing with the same key at once both stay signed in', async () => {
    const { refreshToken } = await (await post('/auth/login', { identifier: 'ana.popescu@example.com', password: DEMO_PASSWORD })).json();
    const [a, b] = await Promise.all([post('/auth/refresh', { refreshToken }), post('/auth/refresh', { refreshToken })]);
    expect([a.status, b.status]).toEqual([200, 200]);
  });

  it('an old key used after signing out is still treated as stolen', async () => {
    const { refreshToken } = await (await post('/auth/login', { identifier: 'ana.popescu@example.com', password: DEMO_PASSWORD })).json();
    const next = (await (await post('/auth/refresh', { refreshToken })).json()).refreshToken;
    await post('/auth/logout', { refreshToken: next });
    expect((await post('/auth/refresh', { refreshToken })).status).toBe(401);
  });

  it('an old key replaced long ago is treated as stolen and ends every session of that device', async () => {
    const { refreshToken } = await (await post('/auth/login', { identifier: 'ana.popescu@example.com', password: DEMO_PASSWORD })).json();
    const next = (await (await post('/auth/refresh', { refreshToken })).json()).refreshToken;
    const { createHash } = await import('crypto');
    await api.prisma.refreshToken.update({ where: { tokenHash: createHash('sha256').update(refreshToken).digest('hex') }, data: { rotatedAt: new Date(Date.now() - 60_000) } });
    expect((await post('/auth/refresh', { refreshToken })).status).toBe(401);
    expect((await post('/auth/refresh', { refreshToken: next })).status).toBe(401);
  });
});
