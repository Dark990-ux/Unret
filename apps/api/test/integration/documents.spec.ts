import ExcelJS from 'exceljs';
import { Api, newCustomer, newProfessional, startApi } from '../helpers';

/** Earnings report (Excel / printable page / email) and the per-job work and payment statement. */
let api: Api;
let origin: string;
let customer: Awaited<ReturnType<typeof newCustomer>>;
let pro: Awaited<ReturnType<typeof newProfessional>>;
let jobId: string;
const month = new Date().toISOString().slice(0, 7);
const open = (url: string) => { const u = new URL(url); return fetch(origin + u.pathname + u.search); };

beforeAll(async () => {
  api = await startApi();
  origin = (await api.app.getUrl()).replace('[::1]', '127.0.0.1');
  customer = await newCustomer(api, 'Report Customer');
  pro = await newProfessional(api, 'Report Pro');
  const r = await api.ok('/requests', { token: customer.token, body: {
    categoryId: pro.categoryId, title: 'Replace kitchen tap', description: 'The kitchen tap drips, replace it with a new one.',
    serviceMode: 'ON_SITE', city: 'București', lat: 44.43, lng: 26.1, addressText: 'Str. Exemplu 3', availabilityMode: 'any', paymentMethod: 'CASH', publish: true, professionalId: pro.professionalId,
  } });
  const o = await api.ok('/offers', { token: pro.token, body: { requestId: r.id, priceMinor: 30000, priceType: 'FIXED', description: 'Replace the tap, test for leaks.', materialsIncluded: false } });
  jobId = (await api.ok(`/offers/${o.id}/accept`, { token: customer.token, body: { revision: 1, paymentMethod: 'CASH' } })).id;
  const now = new Date();
  await api.prisma.payment.createMany({ data: [
    { jobId, method: 'CASH', grossMinor: 30000, currency: 'RON', status: 'CONFIRMED', confirmedAt: now },
    { jobId, method: 'PLATFORM', provider: 'mock', grossMinor: 10000, platformFeeMinor: 1000, providerFeeMinor: 200, payoutMinor: 8800, currency: 'RON', status: 'SUCCEEDED', payoutStatus: 'SENT', confirmedAt: now },
    { jobId, method: 'TRANSFER', grossMinor: 5000, currency: 'RON', status: 'AWAITING_CONFIRMATION' }, // not received yet: left out
  ] });
});
afterAll(async () => { await api.close(); });

it('the month adds up: received, fees, net to the professional, by method', async () => {
  const r = await api.ok(`/documents/earnings?month=${month}`, { token: pro.token });
  expect(r.rows).toHaveLength(2);
  expect(r.totals).toEqual({ grossMinor: 40000, feeMinor: 1000, cardFeeMinor: 200, refundedMinor: 0, netMinor: 38800 });
  expect(r.methods.map((m: any) => m.method).sort()).toEqual(['CASH', 'PLATFORM']);
  expect((await api.call(`/documents/earnings?month=${month}`, { token: customer.token })).status).toBe(403);
  expect((await api.call('/documents/earnings?month=2026-13', { token: pro.token })).status).toBe(400);
});

it('Excel and printable page open through a short-lived link', async () => {
  const { url } = await api.ok('/documents/earnings/link', { token: pro.token, body: { month, format: 'xlsx' } });
  const x = await open(url);
  expect(x.status).toBe(200);
  expect(x.headers.get('content-type')).toMatch(/spreadsheetml/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await x.arrayBuffer()) as any);
  const text = JSON.stringify(wb.worksheets[0].getSheetValues());
  expect(text).toMatch(/Replace kitchen tap/);
  const { url: html } = await api.ok('/documents/earnings/link', { token: pro.token, body: { month, format: 'html' } });
  const h = await (await open(html)).text();
  expect(h).toMatch(/Replace kitchen tap/);
  expect(h).toMatch(/388[.,]00/);
  // A tampered or made-up link does not work.
  expect((await open(url.replace(/.$/, (c: string) => (c === 'A' ? 'B' : 'A')))).status).toBe(404);
  expect((await fetch(`${origin}/api/v1/documents/file?token=abc.def`)).status).toBe(404);
});

it('the report can be emailed to the professional', async () => {
  expect(await api.ok('/documents/earnings/email', { token: pro.token, body: { month } })).toMatchObject({ ok: true, email: pro.email });
});

it('the job statement: both sides, nobody else; never called an invoice', async () => {
  for (const tok of [customer.token, pro.token]) {
    const { url } = await api.ok(`/documents/jobs/${jobId}/statement-link`, { token: tok, body: {} });
    const h = await (await open(url)).text();
    expect(h).toMatch(/Replace kitchen tap/);
    expect(h).toMatch(/not a fiscal invoice|nu este factură fiscală/);
  }
  const stranger = await newCustomer(api, 'Stranger');
  expect((await api.call(`/documents/jobs/${jobId}/statement-link`, { token: stranger.token, body: {} })).status).toBe(404);
});
