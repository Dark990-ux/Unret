import { Api, newCustomer, startApi } from '../helpers';

/** The address book: saved addresses picked in one tap, private to their owner, exported and deleted with the account. */
let api: Api;
let ana: Awaited<ReturnType<typeof newCustomer>>;
let other: Awaited<ReturnType<typeof newCustomer>>;

beforeAll(async () => {
  api = await startApi();
  ana = await newCustomer(api, 'Address Customer');
  other = await newCustomer(api, 'Other Customer');
});
afterAll(async () => { await api.close(); });

it('the first address becomes the default; coordinates come from the city', async () => {
  const list = await api.ok('/users/me/addresses', { token: ana.token, body: { kind: 'home', city: 'Cluj-Napoca', addressText: 'Str. Memorandumului 10, ap. 4' } });
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ kind: 'home', label: null, city: 'Cluj-Napoca', isDefault: true, addressText: 'Str. Memorandumului 10, ap. 4' });
  expect(list[0].lat).toBeCloseTo(46.77, 1);
});

it('a new default replaces the old one; deleting the default passes it on', async () => {
  let list = await api.ok('/users/me/addresses', { token: ana.token, body: { kind: 'family', label: "Parents' flat", city: 'București', lat: 44.45, lng: 26.08, isDefault: true } });
  expect(list.map((a: any) => [a.label ?? a.kind, a.isDefault])).toEqual([["Parents' flat", true], ['home', false]]);
  list = await api.ok(`/users/me/addresses/${list[0].id}`, { method: 'DELETE', token: ana.token });
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ kind: 'home', isDefault: true });
  list = await api.ok(`/users/me/addresses/${list[0].id}`, { method: 'PATCH', token: ana.token, body: { label: 'Home (new)', addressText: 'Str. Horea 2' } });
  expect(list[0]).toMatchObject({ label: 'Home (new)', addressText: 'Str. Horea 2', city: 'Cluj-Napoca', isDefault: true });
});

it('refuses unknown cities without coordinates, and more than 10 addresses', async () => {
  expect((await api.call('/users/me/addresses', { token: ana.token, body: { city: 'Atlantis' } })).status).toBe(400);
  for (let i = 0; i < 9; i++) await api.ok('/users/me/addresses', { token: ana.token, body: { label: `Place ${i}`, city: 'Iași' } });
  const r = await api.call('/users/me/addresses', { token: ana.token, body: { label: 'One too many', city: 'Iași' } });
  expect(r.status).toBe(400);
});

it('addresses are private', async () => {
  const mine = await api.ok('/users/me/addresses', { token: ana.token });
  expect(await api.ok('/users/me/addresses', { token: other.token })).toEqual([]);
  expect((await api.call(`/users/me/addresses/${mine[0].id}`, { method: 'PATCH', token: other.token, body: { label: 'mine now' } })).status).toBe(404);
  expect((await api.call(`/users/me/addresses/${mine[0].id}`, { method: 'DELETE', token: other.token })).status).toBe(404);
});

it('are in "Download my data" and are deleted with the account', async () => {
  const exp = await api.ok('/users/me/export', { token: ana.token });
  expect(exp.data.savedAddresses.length).toBe(10);
  // A stolen session alone cannot delete the account: the password is asked again.
  expect((await api.call('/users/me', { method: 'DELETE', token: ana.token, body: { password: 'not-the-password' } })).status).toBe(400);
  expect((await api.call('/users/me', { method: 'DELETE', token: ana.token })).status).toBe(400);
  await api.ok('/users/me', { method: 'DELETE', token: ana.token, body: { password: ana.password } });
  expect(await api.prisma.savedAddress.count({ where: { userId: ana.id } })).toBe(0);
});
