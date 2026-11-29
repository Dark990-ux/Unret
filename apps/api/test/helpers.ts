import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

export const DEMO_PASSWORD = 'Unret-demo-2026!';
/** A short unique tag, so tests never collide with each other or with demo data. */
export const tag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type Api = {
  app: INestApplication;
  prisma: PrismaClient;
  call: <T = any>(path: string, opts?: { token?: string; body?: unknown; method?: string }) => Promise<{ status: number; data: T }>;
  /** Like call, but fails the test with the server's message if the status is 400 or more. */
  ok: <T = any>(path: string, opts?: { token?: string; body?: unknown; method?: string }) => Promise<T>;
  login: (identifier: string, password?: string) => Promise<string>;
  close: () => Promise<void>;
};

/** Starts the real API (all modules, real database) on a random port. */
export async function startApi(): Promise<Api> {
  const { createApp } = await import('../src/main');
  const app = await createApp();
  await app.listen(0);
  const base = (await app.getUrl()).replace('[::1]', '127.0.0.1') + '/api/v1';
  const prisma = new PrismaClient();
  const call: Api['call'] = async (path, opts = {}) => {
    const r = await fetch(base + path, {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await r.text();
    let data: any = text;
    try { data = text ? JSON.parse(text) : null; } catch { /* plain text */ }
    return { status: r.status, data };
  };
  const ok: Api['ok'] = async (path, opts) => {
    const r = await call(path, opts);
    if (r.status >= 400) throw new Error(`${opts?.method ?? (opts?.body !== undefined ? 'POST' : 'GET')} ${path} → ${r.status}: ${JSON.stringify(r.data?.message ?? r.data)}`);
    return r.data;
  };
  const login = async (identifier: string, password = DEMO_PASSWORD) => (await ok<{ accessToken: string }>('/auth/login', { body: { identifier, password } })).accessToken;
  return { app, prisma, call, ok, login, close: async () => { await prisma.$disconnect(); await app.close(); } };
}

/** A brand-new customer account. */
export async function newCustomer(api: Api, name = 'Test Customer') {
  const email = `customer.${tag()}@test.unret.ro`;
  const password = 'Test-password-2026';
  const r = await api.ok<{ accessToken: string }>('/auth/register', { body: { name, email, password, countryCode: 'RO', preferredLanguage: 'en', acceptTerms: true } });
  const me = await api.ok('/auth/me', { token: r.accessToken });
  return { token: r.accessToken, email, password, id: me.id as string };
}

/** A brand-new professional (handyman in Bucharest — not a regulated service), visible and accepting requests. */
export async function newProfessional(api: Api, name = 'Test Handyman', slug = 'handyman') {
  const c = await newCustomer(api, name);
  const category = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug } });
  const p = await api.ok('/professionals/onboard', { token: c.token, body: { accountType: 'INDIVIDUAL', businessName: `${name} ${tag()}`, categoryIds: [category.id], city: 'București', lat: 44.4268, lng: 26.1025, serviceRadiusKm: 30 } });
  // Complete the profile directly, as a real professional would through the editor.
  await api.prisma.professionalProfile.update({
    where: { id: p.id },
    data: { visibility: 'PUBLIC', acceptingRequests: true, headline: 'Handyman for tests', biography: 'Professional created by the automated tests. Small repairs, mounting, assembly.',
      availabilityRules: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '00:00', endTime: '23:59' })) } },
  });
  return { ...c, professionalId: p.id as string, categoryId: category.id };
}
