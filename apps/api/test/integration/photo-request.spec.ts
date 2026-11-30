import http from 'http';
import sharp from 'sharp';
import { Api, newCustomer, startApi } from '../helpers';

/**
 * "Start with a photo", against a fake Claude server on this machine: the real code runs end to end
 * (upload, resize, request, parsing) without calling the real API or spending money.
 */
let api: Api;
let fake: http.Server;
let lastRequest: any = null;
let reply: Record<string, unknown> = {};
let stopReason = 'end_turn';

beforeAll(async () => {
  fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      lastRequest = { headers: req.headers, url: req.url, body: JSON.parse(body) };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({
        id: 'msg_test', type: 'message', role: 'assistant', model: lastRequest.body.model, stop_reason: stopReason, stop_sequence: null,
        content: stopReason === 'refusal' ? [] : [{ type: 'text', text: JSON.stringify(reply) }],
        usage: { input_tokens: 1200, output_tokens: 90 },
      }));
    });
  });
  await new Promise<void>((ok) => fake.listen(0, ok));
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(fake.address() as any).port}`;
  process.env.AI_PHOTO_PER_HOUR = '3';
  api = await startApi();
});
afterAll(async () => { await api.close(); fake.close(); delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_BASE_URL; });

/** A big photo (3000×2000) uploaded like the app does. */
async function upload(token: string) {
  const png = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#4477aa' } }).png().toBuffer();
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'leak.png');
  form.append('purpose', 'request');
  const base = (await api.app.getUrl()).replace('[::1]', '127.0.0.1');
  const r = await fetch(`${base}/api/v1/files`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  return (await r.json()).key as string;
}

it('reports whether the feature is on', async () => {
  const c = await newCustomer(api);
  expect(await api.ok('/ai/status', { token: c.token })).toEqual({ photoRequest: true });
});

it('suggests the service, a title and a description from a photo', async () => {
  const c = await newCustomer(api);
  const key = await upload(c.token);
  reply = { understood: true, categorySlug: 'plumbing', title: 'Robinetul din bucătărie picură', description: 'Robinetul de la chiuveta din bucătărie picură continuu.', urgency: 'NORMAL', serviceMode: 'ON_SITE', safetyWarning: '', confidence: 'high' };
  const r = await api.ok('/ai/photo-request', { token: c.token, body: { imageKeys: [key], note: 'picură de ieri', locale: 'ro' } });
  expect(r).toMatchObject({ understood: true, suggestion: { categorySlug: 'plumbing', title: 'Robinetul din bucătărie picură', categoryId: expect.any(String), safetyWarning: null } });

  // What was sent to Claude:
  const b = lastRequest.body;
  expect(b.model).toBe('claude-opus-5-5');
  expect(lastRequest.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
  expect(b.fallbacks).toBe('default');
  expect(b.output_config.format.type).toBe('json_schema');
  expect(b.output_config.format.schema.properties.categorySlug.enum).toEqual(expect.arrayContaining(['plumbing', 'electrical', 'other']));
  expect(b.system).toMatch(/Romanian/);
  const img = b.messages[0].content.find((x: any) => x.type === 'image');
  expect(img.source.media_type).toBe('image/jpeg');
  const meta = await sharp(Buffer.from(img.source.data, 'base64')).metadata();
  expect(Math.max(meta.width!, meta.height!)).toBe(1280); // shrunk from 3000 px
  expect(b.messages[0].content.at(-1).text).toContain('picură de ieri');
});

it('a photo that shows no job, or a refusal, gives no suggestion', async () => {
  const c = await newCustomer(api);
  const key = await upload(c.token);
  reply = { understood: false, categorySlug: 'other', title: '', description: '', urgency: 'NORMAL', serviceMode: 'ON_SITE', safetyWarning: '', confidence: 'low' };
  expect(await api.ok('/ai/photo-request', { token: c.token, body: { imageKeys: [key] } })).toEqual({ understood: false, suggestion: null });
  stopReason = 'refusal';
  expect(await api.ok('/ai/photo-request', { token: c.token, body: { imageKeys: [key] } })).toEqual({ understood: false, suggestion: null });
  stopReason = 'end_turn';
});

it('someone else\'s photo cannot be used, and there is an hourly limit', async () => {
  const a = await newCustomer(api), b = await newCustomer(api);
  const key = await upload(a.token);
  expect((await api.call('/ai/photo-request', { token: b.token, body: { imageKeys: [key] } })).status).toBe(400);
  reply = { understood: true, categorySlug: 'handyman', title: 'Raft de montat', description: 'Un raft de montat pe perete.', urgency: 'LOW', serviceMode: 'ON_SITE', safetyWarning: '', confidence: 'medium' };
  for (let i = 0; i < 3; i++) await api.ok('/ai/photo-request', { token: a.token, body: { imageKeys: [key] } });
  const over = await api.call('/ai/photo-request', { token: a.token, body: { imageKeys: [key] } });
  expect(over.status).toBe(400);
  expect(over.data.message).toMatch(/last hour/);
});

it('needs a login and at least one photo', async () => {
  expect((await api.call('/ai/photo-request', { body: { imageKeys: ['x'] } })).status).toBe(401);
  const c = await newCustomer(api);
  expect((await api.call('/ai/photo-request', { token: c.token, body: { imageKeys: [] } })).status).toBe(400);
});
