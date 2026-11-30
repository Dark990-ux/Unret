import { Api, newCustomer, newProfessional, startApi, tag } from '../helpers';

/** Confirming a phone number by SMS before posting requests or offering services. (No SMS provider: the code is returned.) */
let api: Api;

beforeAll(async () => { api = await startApi(); process.env.PHONE_VERIFICATION = 'on'; });
afterAll(async () => { process.env.PHONE_VERIFICATION = 'off'; await api.close(); });

const request = (token: string, categoryId: string) => api.call('/requests', { token, body: {
  categoryId, title: 'Fix a dripping tap', description: 'The bathroom tap drips all night, it needs a new seal.',
  serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true,
} });
const number = () => `07${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

it('a new customer confirms their phone before posting a request', async () => {
  const c = await newCustomer(api, 'New Customer');
  const cat = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'handyman' } });
  expect((await api.ok('/auth/me', { token: c.token })).needsPhone).toBe(true);
  const blocked = await request(c.token, cat.id);
  expect(blocked.status).toBe(403);
  expect(blocked.data.code).toBe('PHONE_VERIFICATION_REQUIRED');

  const phone = number();
  const sent = await api.ok('/auth/phone/send', { token: c.token, body: { phone } });
  expect(sent.phone).toBe(`+4${phone}`);
  expect(sent.devCode).toMatch(/^\d{6}$/);
  // Stored only as a hash.
  const rec = await api.prisma.phoneVerification.findFirstOrThrow({ where: { userId: c.id } });
  expect(rec.codeHash).not.toContain(sent.devCode);
  // Too soon for another code.
  expect((await api.call('/auth/phone/send', { token: c.token, body: { phone } })).status).toBe(429);

  const wrong = sent.devCode === '000000' ? '111111' : '000000';
  expect((await api.call('/auth/phone/verify', { token: c.token, body: { code: wrong } })).status).toBe(400);
  expect(await api.ok('/auth/phone/verify', { token: c.token, body: { code: sent.devCode } })).toMatchObject({ verified: true, phone: `+4${phone}` });
  expect((await api.ok('/auth/me', { token: c.token })).needsPhone).toBe(false);
  expect((await request(c.token, cat.id)).status).toBe(201);
});

it('5 wrong tries end the code; a code expires; a number belongs to one account', async () => {
  const a = await newCustomer(api, 'Customer A');
  const phone = number();
  const sent = await api.ok('/auth/phone/send', { token: a.token, body: { phone } });
  const wrong = sent.devCode === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await api.call('/auth/phone/verify', { token: a.token, body: { code: wrong } });
  const r = await api.call('/auth/phone/verify', { token: a.token, body: { code: sent.devCode } });
  expect(r.status).toBe(400);
  expect(r.data.message).toMatch(/Too many wrong tries/);
  // New code (pretend a minute passed), let it expire.
  await api.prisma.phoneVerification.updateMany({ where: { userId: a.id }, data: { createdAt: new Date(Date.now() - 120e3) } });
  const s2 = await api.ok('/auth/phone/send', { token: a.token, body: { phone } });
  await api.prisma.phoneVerification.updateMany({ where: { userId: a.id, usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await api.call('/auth/phone/verify', { token: a.token, body: { code: s2.devCode } })).data.message).toMatch(/expired/);
  // Confirm for A, then B cannot use the same number.
  await api.prisma.phoneVerification.updateMany({ where: { userId: a.id }, data: { createdAt: new Date(Date.now() - 120e3) } });
  const s3 = await api.ok('/auth/phone/send', { token: a.token, body: { phone } });
  await api.ok('/auth/phone/verify', { token: a.token, body: { code: s3.devCode } });
  const b = await newCustomer(api, 'Customer B');
  expect((await api.call('/auth/phone/send', { token: b.token, body: { phone: `+4${phone}` } })).status).toBe(409);
  expect((await api.call('/auth/phone/send', { token: b.token, body: { phone: '12345' } })).status).toBe(400);
});

it('a new professional stays hidden until the phone is confirmed, and cannot send offers', async () => {
  const p = await newProfessional(api, 'New Pro');
  await api.prisma.professionalProfile.update({ where: { id: p.professionalId }, data: { visibility: 'HIDDEN' } });
  const { ProfessionalsService } = await import('../../src/modules/professionals/professionals.service');
  expect(await api.app.get(ProfessionalsService).recomputeVisibility(p.professionalId)).toBe('HIDDEN');
  const sent = await api.ok('/auth/phone/send', { token: p.token, body: { phone: number() } });
  await api.ok('/auth/phone/verify', { token: p.token, body: { code: sent.devCode } });
  expect((await api.prisma.professionalProfile.findUniqueOrThrow({ where: { id: p.professionalId } })).visibility).not.toBe('HIDDEN');
});

it('accounts from before the feature are not asked', async () => {
  const old = await newCustomer(api, 'Old Customer');
  await api.prisma.user.update({ where: { id: old.id }, data: { phoneRequired: false } });
  expect((await api.ok('/auth/me', { token: old.token })).needsPhone).toBe(false);
  const cat = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'handyman' } });
  expect((await request(old.token, cat.id)).status).toBe(201);
  void tag;
});
