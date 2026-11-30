import sharp from 'sharp';
import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Before/after photos: on the job for both sides; on the public profile only with the customer's permission. */
let api: Api;
let base: string;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let jobId: string;

/** A real JPEG with hidden metadata, like a phone photo. */
const photo = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#88aacc' } }).jpeg().withMetadata({ exif: { IFD0: { Make: 'TestPhone', Model: 'X1' } } }).toBuffer();
async function upload(token: string, purpose: string) {
  const form = new FormData();
  form.append('purpose', purpose);
  form.append('file', new Blob([await photo()], { type: 'image/jpeg' }), 'IMG_0001.jpg');
  const r = await fetch(`${base}/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  const data = await r.json();
  if (r.status >= 400) throw new Error(JSON.stringify(data));
  return data as { key: string; url: string };
}

beforeAll(async () => {
  api = await startApi();
  base = (await api.app.getUrl()).replace('[::1]', '127.0.0.1') + '/api/v1';
  customer = await newCustomer(api, 'Photo Customer');
  pro = await newProfessional(api, 'Photo Pro');
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Bathroom shelf at Str. Secret 9', description: 'Mount a glass shelf above the sink.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 9000, priceType: 'FIXED', description: 'Mount the shelf, level it.', materialsIncluded: false } });
  jobId = (await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } })).id;
});
afterAll(async () => { await api.close(); });

it('uploaded photos lose their hidden metadata (location, phone)', async () => {
  const f = await upload(pro.token, 'job');
  // Read it back through this test server (signed links point at the configured public address).
  const u = new URL(f.url, 'http://x');
  const res = await fetch(base.replace('/api/v1', '') + u.pathname + u.search);
  expect(res.status).toBe(200);
  const stored = await res.arrayBuffer();
  const meta = await sharp(Buffer.from(stored)).metadata();
  expect(meta.exif).toBeUndefined();
});

it('the professional adds before and after photos; both sides see them', async () => {
  await api.ok(`/jobs/${jobId}/photos`, { token: pro.token, body: { fileKey: (await upload(pro.token, 'job')).key, phase: 'before' } });
  const j = await api.ok(`/jobs/${jobId}/photos`, { token: pro.token, body: { fileKey: (await upload(pro.token, 'job')).key, phase: 'after' } });
  expect(j.photos.map((p: any) => p.phase)).toEqual(['before', 'after']);
  expect((await api.ok(`/jobs/${jobId}`, { token: customer.token })).photos).toHaveLength(2);
  // Not the customer, not someone else's file.
  expect((await api.call(`/jobs/${jobId}/photos`, { token: customer.token, body: { fileKey: (await upload(customer.token, 'job')).key, phase: 'after' } })).status).toBe(403);
  const other = await newProfessional(api, 'Other Pro');
  expect((await api.call(`/jobs/${jobId}/photos`, { token: pro.token, body: { fileKey: (await upload(other.token, 'job')).key, phase: 'after' } })).status).toBe(400);
});

it('nothing is public until the customer allows it, and only after completion', async () => {
  expect((await api.call(`/jobs/${jobId}/portfolio/request`, { token: pro.token, body: { caption: 'Glass shelf above the sink' } })).status).toBe(400); // not started yet
  await api.ok(`/jobs/${jobId}/start`, { token: pro.token, body: {} });
  await api.ok(`/jobs/${jobId}/portfolio/request`, { token: pro.token, body: { caption: 'Glass shelf above the sink' } });
  expect((await api.call(`/jobs/${jobId}/portfolio/request`, { token: pro.token, body: { caption: 'Again' } })).status).toBe(400);
  expect((await api.call(`/jobs/${jobId}/portfolio/answer`, { token: pro.token, body: { allow: true } })).status).toBe(403);
  await api.ok(`/jobs/${jobId}/portfolio/answer`, { token: customer.token, body: { allow: true } });
  let profile = await api.ok(`/professionals/${pro.professionalId}`);
  expect(profile.portfolio).toHaveLength(0); // job not completed yet
  await api.ok(`/jobs/${jobId}/confirm-completion`, { token: pro.token, body: {} });
  await api.ok(`/jobs/${jobId}/confirm-completion`, { token: customer.token, body: {} });
  profile = await api.ok(`/professionals/${pro.professionalId}`);
  expect(profile.portfolio).toHaveLength(1);
  expect(profile.portfolio[0]).toMatchObject({ title: 'Glass shelf above the sink', fromJob: true });
  expect(profile.portfolio[0].beforeUrl).toBeTruthy();
  // The customer's own words (title with the address) never reach the profile.
  expect(JSON.stringify(profile.portfolio)).not.toMatch(/Secret/);
});

it('the customer can take it back; the photos leave the profile', async () => {
  await api.ok(`/jobs/${jobId}/portfolio/answer`, { token: customer.token, body: { allow: false } });
  const profile = await api.ok(`/professionals/${pro.professionalId}`);
  expect(profile.portfolio).toHaveLength(0);
  expect((await api.ok(`/jobs/${jobId}`, { token: pro.token })).portfolioConsent).toBe('refused');
  // And cannot be asked again.
  expect((await api.call(`/jobs/${jobId}/portfolio/request`, { token: pro.token, body: { caption: 'Please?' } })).status).toBe(400);
});
