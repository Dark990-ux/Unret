import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** "My account": the numbers and the profile checklist. */
let api: Api;
beforeAll(async () => { api = await startApi(); });
afterAll(async () => { await api.close(); });

it('a new customer starts from zero and sees what to complete', async () => {
  const c = await newCustomer(api, 'Summary Customer');
  const s = await api.ok('/users/me/summary', { token: c.token });
  expect(s).toMatchObject({
    requests: { open: 0, drafts: 0 }, jobs: { active: 0, completed: 0 }, professionals: { hired: 0, saved: 0 },
    reviews: { written: 0, toWrite: 0 }, paid: { amountMinor: 0, currency: 'RON' }, addresses: 0, alerts: 0,
    security: { twoFactor: false, passkeys: 0, phoneVerified: false }, profile: { photo: false, city: false },
  });
  expect(new Date(s.memberSince).getTime()).toBeGreaterThan(Date.now() - 60e3);

  // Saving a professional and an address shows up straight away.
  const pro = await newProfessional(api, 'Summary Pro');
  await api.ok(`/users/me/saved/${pro.professionalId}`, { method: 'POST', token: c.token });
  await api.ok('/users/me/addresses', { token: c.token, body: { kind: 'home', label: 'Acasă', addressText: 'Str. Exemplu 1', city: 'București' } });
  const s2 = await api.ok('/users/me/summary', { token: c.token });
  expect(s2.professionals.saved).toBe(1);
  expect(s2.addresses).toBe(1);
});

it('counts finished jobs, the professionals hired and what was paid', async () => {
  const token = await api.login('ana.popescu@example.com');
  const s = await api.ok('/users/me/summary', { token });
  expect(s.jobs.completed).toBeGreaterThanOrEqual(1);
  expect(s.professionals.hired).toBeGreaterThanOrEqual(1);
  expect(s.paid.amountMinor).toBeGreaterThan(0);
  expect(s.reviews.written + s.reviews.toWrite).toBe(s.jobs.completed);
});

it('needs to be signed in, and /auth/me carries the photo address', async () => {
  expect((await api.call('/users/me/summary')).status).toBe(401);
  const c = await newCustomer(api);
  expect(await api.ok('/auth/me', { token: c.token })).toHaveProperty('avatarUrl', null);
});
