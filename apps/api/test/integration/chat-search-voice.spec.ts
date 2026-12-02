import { snippet } from '../../src/modules/conversations/conversations.service';
import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Searching chat history, opening a conversation at a result, and voice messages. */
let api: Api;
let base: string;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let other: Awaited<ReturnType<typeof newCustomer>>;
let convId: string;

beforeAll(async () => {
  api = await startApi();
  base = (await api.app.getUrl()).replace('[::1]', '127.0.0.1') + '/api/v1';
  customer = await newCustomer(api, 'Searching Customer');
  other = await newCustomer(api, 'Nosy Customer');
  pro = await newProfessional(api, 'Searched Pro');
  convId = (await api.ok('/conversations', { token: customer.token, body: { professionalId: pro.professionalId } })).id;
});
afterAll(async () => { await api.close(); });

const upload = async (token: string, purpose: string, bytes: Buffer, type: string, name: string) => {
  const form = new FormData();
  form.append('purpose', purpose);
  form.append('file', new Blob([bytes], { type }), name);
  const r = await fetch(base + '/files', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  return { status: r.status, data: await r.json() };
};
// The first bytes of a WebM file, enough to be recognised as audio.
const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(400, 1)]);

it('finds messages ignoring case and Romanian diacritics, only in my own conversations', async () => {
  await api.ok(`/conversations/${convId}/messages`, { token: customer.token, body: { body: 'Am o problemă cu țeava de la chiuvetă, curge apa.' } });
  await api.ok(`/conversations/${convId}/messages`, { token: pro.token, body: { body: 'Pot veni mâine dimineață să schimb garnitura.' } });

  const r = await api.ok('/conversations/search?q=TEAVA', { token: customer.token });
  expect(r.results).toHaveLength(1);
  expect(r.results[0]).toMatchObject({ conversationId: convId, mine: true, counterpart: { name: expect.any(String) } });
  expect(r.results[0].snippet).toContain('țeava');

  expect((await api.ok('/conversations/search?q=maine dimineata', { token: pro.token })).results).toHaveLength(1);
  expect((await api.ok(`/conversations/${convId}/search?q=garnitura`, { token: customer.token })).results).toHaveLength(1);
  // Someone else finds nothing and cannot search inside the conversation.
  expect((await api.ok('/conversations/search?q=teava', { token: other.token })).results).toHaveLength(0);
  expect((await api.call(`/conversations/${convId}/search?q=teava`, { token: other.token })).status).toBe(403);
  // Too short, and wildcards are literal.
  expect((await api.ok('/conversations/search?q=a', { token: customer.token })).results).toHaveLength(0);
  expect((await api.ok('/conversations/search?q=%25%25', { token: customer.token })).results).toHaveLength(0);
});

it('opens a long conversation at a search result and pages forward', async () => {
  const conv = (await api.ok('/conversations', { token: other.token, body: { professionalId: pro.professionalId } })).id;
  const start = Date.now() - 200 * 60_000;
  await api.prisma.message.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ conversationId: conv, senderId: other.id, body: i === 30 ? 'Codul de la interfon este 1234' : `Mesaj ${i}`, createdAt: new Date(start + i * 60_000) })) });
  const hit = (await api.ok('/conversations/search?q=interfon', { token: other.token })).results[0];
  const page = await api.ok(`/conversations/${conv}/messages?around=${hit.messageId}`, { token: other.token });
  expect(page.messages.some((m: any) => m.id === hit.messageId)).toBe(true);
  expect(page).toMatchObject({ hasMore: true, hasNewer: true });
  const next = await api.ok(`/conversations/${conv}/messages?after=${encodeURIComponent(page.messages.at(-1).createdAt)}`, { token: other.token });
  expect(new Date(next.messages[0].createdAt).getTime()).toBeGreaterThan(new Date(page.messages.at(-1).createdAt).getTime());
  expect(next.messages.length).toBeGreaterThan(0);
});

it('sends a voice message, and the recording streams in byte ranges', async () => {
  const up = await upload(customer.token, 'voice', webm, 'audio/webm;codecs=opus', 'voice.webm');
  expect(up.status).toBe(201);
  expect(up.data.mime).toBe('audio/webm');
  const sent = await api.ok(`/conversations/${convId}/messages`, { token: customer.token, body: { voiceKey: up.data.key, durationSec: 999 } });
  expect(sent).toMatchObject({ kind: 'VOICE', attachmentMime: 'audio/webm', durationSec: 300, body: '' });
  const part = await fetch(base.replace(/\/api\/v1$/, '') + new URL(sent.attachmentUrl, 'http://x').pathname + new URL(sent.attachmentUrl, 'http://x').search, { headers: { range: 'bytes=0-3' } });
  expect(part.status).toBe(206);
  expect(part.headers.get('content-range')).toBe(`bytes 0-3/${webm.length}`);
  expect(Buffer.from(await part.arrayBuffer())).toEqual(webm.subarray(0, 4));
  const n = await api.prisma.notification.findFirst({ where: { userId: pro.id, type: 'NEW_MESSAGE' }, orderBy: { createdAt: 'desc' } });
  expect(n?.body).toMatch(/Mesaj vocal|Voice message/);
});

it('rejects files that are not audio, and someone else\'s recording', async () => {
  const fake = await upload(customer.token, 'voice', Buffer.from('<html>not audio at all</html>'), 'audio/webm', 'x.webm');
  expect(fake.status).toBe(400);
  const theirs = await upload(other.token, 'voice', webm, 'audio/webm', 'v.webm');
  expect((await api.call(`/conversations/${convId}/messages`, { token: customer.token, body: { voiceKey: theirs.data.key, durationSec: 3 } })).status).toBe(400);
});

it('snippet shows the text around the match', () => {
  const long = 'Bună ziua! '.repeat(20) + 'Șurubul de la balama s-a rupt ieri seară.' + ' Mulțumesc.'.repeat(20);
  const s = snippet(long, 'surubul');
  expect(s).toContain('Șurubul');
  expect(s.startsWith('…') && s.endsWith('…')).toBe(true);
  expect(s.length).toBeLessThanOrEqual(122);
});
