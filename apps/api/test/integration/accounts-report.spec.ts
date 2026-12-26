import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Admin "Accounts report": counts for analytics staff, the full list with contact details only for owners. */
let api: Api;
let owner: string;
beforeAll(async () => { api = await startApi(); owner = await api.login('admin@unret.ro'); });
afterAll(async () => { await api.close(); });

it('counts clients, professionals and cities, and new accounts show up straight away', async () => {
  const before = await api.ok('/admin/accounts-report?days=30', { token: owner });
  const c = await newCustomer(api, 'Report Customer');
  await api.prisma.user.update({ where: { id: c.id }, data: { city: '  cluj-napoca ' } });
  await newProfessional(api, 'Report Pro');
  const r = await api.ok('/admin/accounts-report?days=30', { token: owner });

  expect(r.accounts.total).toBe(before.accounts.total + 2);
  expect(r.accounts.professionals).toBe(before.accounts.professionals + 1);
  expect(r.accounts.customersOnly).toBe(before.accounts.customersOnly + 1);
  expect(r.accounts.customersOnly + r.accounts.professionals + r.accounts.admins).toBe(r.accounts.total);
  expect(r.newAccounts.today).toBe(before.newAccounts.today + 2);
  // City names are grouped whatever their case or spaces.
  expect(r.cities.customers.find((x: any) => x.city === 'Cluj-Napoca')?.count).toBeGreaterThanOrEqual(1);
  expect(r.cities.professionals.find((x: any) => x.city === 'București')?.count).toBeGreaterThanOrEqual(1);
  // One chart point per day of the period, ending today.
  expect(r.newAccounts.series.length).toBeGreaterThanOrEqual(30);
  expect(r.newAccounts.series.at(-1).day).toBe(new Date().toISOString().slice(0, 10));
  expect(r.professionals.topServices[0].name.ro).toBeTruthy();
  // The report holds counts only, never an email address.
  expect(JSON.stringify(r)).not.toContain('@');
});

it('only owners download the list with contact details, and every download is logged', async () => {
  const res = await fetch((await api.app.getUrl()).replace('[::1]', '127.0.0.1') + '/api/v1/admin/accounts.csv', { headers: { authorization: `Bearer ${owner}` } });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('text/csv');
  const csv = await res.text();
  const [head, ...rows] = csv.replace(/^\uFEFF/, '').split('\r\n');
  expect(head.split(',').slice(0, 4)).toEqual(['Nume', 'Email', 'Telefon', 'Tip cont']);
  expect(rows.some((l) => l.includes('ana.popescu@example.com') && l.includes('Client'))).toBe(true);
  expect(rows.some((l) => l.includes('ion.electric@example.com') && l.includes('Profesionist'))).toBe(true);
  expect(await api.prisma.auditLog.count({ where: { action: 'admin.accounts.export', actorId: (await api.ok('/auth/me', { token: owner })).id } })).toBeGreaterThanOrEqual(1);

  // Finance staff see the counts but not the list; normal users see neither.
  const f = await newCustomer(api, 'Finance Staff');
  await api.ok('/admin/team', { token: owner, body: { email: f.email, role: 'FINANCE' } });
  const finance = await api.login(f.email, f.password);
  expect((await api.call('/admin/accounts-report', { token: finance })).status).toBe(200);
  expect((await api.call('/admin/accounts.csv', { token: finance })).status).toBe(403);
  const u = await newCustomer(api);
  expect((await api.call('/admin/accounts-report', { token: u.token })).status).toBe(403);
  expect((await api.call('/admin/accounts.csv', { token: u.token })).status).toBe(403);
});
