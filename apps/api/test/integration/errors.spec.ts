import { Api, newCustomer, startApi, tag } from '../helpers';

let api: Api;
let owner: string;
beforeAll(async () => { api = await startApi(); owner = await api.login('admin@unret.ro'); });
afterAll(async () => { await api.close(); });

const report = (token: string | undefined, message: string, where = '/jobs/7d6717fa-22d1-45bc-b0c9-daec89c85c9f') => api.call('/errors', { token, body: {
  source: 'app', name: 'TypeError', message, stack: `TypeError: ${message}\n    at JobScreen (app/jobs/[id].tsx:40:12)`, where, platform: 'android', device: 'Pixel 7 · android 14', release: '1.0.0',
} });

it('the app reports a crash (signed in or not) → one group, counted, with the person and the phone', async () => {
  const c = await newCustomer(api, 'Crash Tester');
  const id = tag();
  expect((await report(c.token, `Cannot read properties of undefined (reading 'items') ${id}`)).status).toBe(201);
  // Same error on another job (different id) and without login → same group.
  await report(undefined, `Cannot read properties of undefined (reading 'items') ${id}`, '/jobs/86e227e9-20fd-4c41-887d-1e7ccfab0f4a');
  const list = await api.ok(`/admin/errors?q=${id}&status=all`, { token: owner });
  expect(list.items).toHaveLength(1);
  const g = list.items[0];
  expect(g).toMatchObject({ source: 'app', count: 2, status: 'OPEN', where: '/jobs/[id]', usersAffected: 1 });
  const d = await api.ok(`/admin/errors/${g.id}`, { token: owner });
  expect(d.events).toHaveLength(2);
  expect(d.people.map((p: any) => p.name)).toEqual(['Crash Tester']);
  expect(d.events[0]).toMatchObject({ platform: 'android', device: 'Pixel 7 · android 14', release: '1.0.0' });
});

it('a new kind of error notifies the administrators; a fixed one that comes back opens again and notifies again', async () => {
  const id = tag();
  const alerts = async () => (await api.ok('/notifications?pageSize=50', { token: owner })).items.filter((n: any) => n.type === 'ERROR_ALERT' && n.body.includes(id));
  await report(undefined, `Payment screen broke ${id}`);
  expect(await alerts()).toHaveLength(1);
  const g = (await api.ok(`/admin/errors?q=${id}`, { token: owner })).items[0];
  expect((await api.ok(`/admin/errors/${g.id}`, { token: owner, method: 'PATCH', body: { status: 'RESOLVED' } })).status).toBe('RESOLVED');
  await api.prisma.errorGroup.update({ where: { id: g.id }, data: { alertedAt: new Date(Date.now() - 7 * 3600e3) } });
  await report(undefined, `Payment screen broke ${id}`);
  expect((await api.ok(`/admin/errors/${g.id}`, { token: owner })).status).toBe('OPEN');
  expect((await alerts()).some((n: any) => /came back|a reapărut/.test(n.title))).toBe(true);
});

it('ignored errors stay quiet', async () => {
  const id = tag();
  await report(undefined, `Noisy browser extension ${id}`);
  const g = (await api.ok(`/admin/errors?q=${id}`, { token: owner })).items[0];
  await api.ok(`/admin/errors/${g.id}`, { token: owner, method: 'PATCH', body: { status: 'IGNORED' } });
  await report(undefined, `Noisy browser extension ${id}`);
  expect((await api.ok(`/admin/errors/${g.id}`, { token: owner })).status).toBe('IGNORED');
});

it('server errors are recorded with the route', async () => {
  const { ErrorsService } = await import('../../src/modules/errors/errors.module');
  const id = tag();
  await api.app.get(ErrorsService).capture({ source: 'api', name: 'PrismaClientKnownRequestError', message: `Unique constraint failed ${id}`, stack: 'Error\n    at JobsService.accept (src/modules/jobs/jobs.service.ts:10:1)', where: 'POST /api/v1/offers/123/accept', method: 'POST', status: 500, platform: 'server' });
  const g = (await api.ok(`/admin/errors?q=${id}&source=api`, { token: owner })).items[0];
  expect(g).toMatchObject({ source: 'api', where: 'POST /api/v1/offers/[n]/accept' });
});

it('only administrators who may see errors can open the list; bad reports are refused', async () => {
  const c = await newCustomer(api);
  expect((await api.call('/admin/errors', { token: c.token })).status).toBe(403);
  const s = await newCustomer(api, 'Support Only');
  await api.ok('/admin/team', { token: owner, body: { email: s.email, role: 'SUPPORT' } });
  expect((await api.call('/admin/errors', { token: await api.login(s.email, s.password) })).status).toBe(403);
  expect((await api.call('/errors', { body: { source: 'evil', name: 'x', message: 'y' } })).status).toBe(400);
});
