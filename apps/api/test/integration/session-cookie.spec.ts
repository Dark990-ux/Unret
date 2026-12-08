import { createHash } from 'crypto';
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
const hash = (k: string) => createHash('sha256').update(k).digest('hex');
const ageRotation = (k: string) => api.prisma.refreshToken.update({ where: { tokenHash: hash(k) }, data: { rotatedAt: new Date(Date.now() - 10 * 60_000) } });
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

  it('an old key whose replacement was then used is treated as stolen and ends every session', async () => {
    const { refreshToken } = await (await post('/auth/login', { identifier: 'ana.popescu@example.com', password: DEMO_PASSWORD })).json();
    const next = (await (await post('/auth/refresh', { refreshToken })).json()).refreshToken;
    const third = (await (await post('/auth/refresh', { refreshToken: next })).json()).refreshToken;
    await ageRotation(refreshToken);
    expect((await post('/auth/refresh', { refreshToken })).status).toBe(401);
    expect((await post('/auth/refresh', { refreshToken: third })).status).toBe(401);
  });
});

describe('keep me signed in', () => {
  const expiry = async (k: string) => (await api.prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hash(k) } })).expiresAt.getTime() - Date.now();

  it('is on by default: 90 days, renewed every time the app or site is used', async () => {
    const c = await newCustomer(api);
    const { refreshToken, remember } = await (await post('/auth/login', { identifier: c.email, password: c.password })).json();
    expect(remember).toBe(true);
    expect(await expiry(refreshToken)).toBeGreaterThan(89 * 864e5);
    // Pretend it was last used 80 days ago: using it gives a new 90-day session.
    await api.prisma.refreshToken.update({ where: { tokenHash: hash(refreshToken) }, data: { expiresAt: new Date(Date.now() + 10 * 864e5) } });
    const next = await (await post('/auth/refresh', { refreshToken })).json();
    expect(await expiry(next.refreshToken)).toBeGreaterThan(89 * 864e5);
    expect(next.sessionId).toBeUndefined();
  });

  it('turned off: the website cookie ends with the browser, and the session after 12 hours', async () => {
    const c = await newCustomer(api);
    const r = await post('/auth/login', { identifier: c.email, password: c.password, remember: false }, WEB);
    expect(r.status).toBe(200);
    const set = r.headers.get('set-cookie')!;
    expect(set).toMatch(/unret_session=.+; Path=\/api\/v1\/auth; HttpOnly; SameSite=Strict/);
    expect(set).not.toMatch(/Max-Age|Expires/);
    const key = cookieOf(r)!;
    const e = await expiry(key);
    expect(e).toBeGreaterThan(11 * 3600e3);
    expect(e).toBeLessThan(13 * 3600e3);
    // Renewing keeps the choice.
    const again = await post('/auth/refresh', {}, { ...WEB, cookie: `unret_session=${key}` });
    expect(again.headers.get('set-cookie')).not.toMatch(/Max-Age/);
    expect(await expiry(cookieOf(again)!)).toBeLessThan(13 * 3600e3);
  });

  it('the phone app stays signed in when the answer with the new key never arrived (app closed, signal lost)', async () => {
    const c = await newCustomer(api);
    const { refreshToken } = await (await post('/auth/login', { identifier: c.email, password: c.password })).json();
    const lost = (await (await post('/auth/refresh', { refreshToken })).json()).refreshToken; // never reached the phone
    await ageRotation(refreshToken); // the app is opened again much later, with the key it still has
    const r = await post('/auth/refresh', { refreshToken });
    expect(r.status).toBe(200);
    const fresh = (await r.json()).refreshToken;
    expect((await post('/auth/refresh', { refreshToken: fresh })).status).toBe(200);
    // The lost key can no longer be used by anyone.
    expect((await post('/auth/refresh', { refreshToken: lost })).status).toBe(401);
  });

  it('a session not used for longer than its time ends', async () => {
    const c = await newCustomer(api);
    const { refreshToken } = await (await post('/auth/login', { identifier: c.email, password: c.password })).json();
    await api.prisma.refreshToken.update({ where: { tokenHash: hash(refreshToken) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await post('/auth/refresh', { refreshToken })).status).toBe(401);
  });
});
