import { Api, newProfessional, startApi } from '../helpers';

/** Public search pages ("Electrician în Cluj-Napoca") and regulated services in search. */
let api: Api;
beforeAll(async () => { api = await startApi(); });
afterAll(async () => { await api.close(); });

it('services have Romanian page addresses', async () => {
  const s = await api.ok('/seo/services');
  expect(s.find((x: any) => x.categorySlug === 'electrical')).toMatchObject({ url: 'electrician', title: 'Electrician' });
  expect(s.find((x: any) => x.categorySlug === 'cleaning')).toMatchObject({ url: 'firma-curatenie' });
  expect(s.some((x: any) => x.categorySlug === 'other')).toBe(false);
});

it('a city page lists professionals serving that city, with prices and nearby cities', async () => {
  const pro = await newProfessional(api, 'Seo Handyman');
  await api.prisma.professionalService.updateMany({ where: { professionalId: pro.professionalId }, data: { pricingType: 'FIXED', indicativePriceMinor: 9900 } });
  // The page shows the best 12: make this one rank first among the test accounts.
  // Earlier test runs left boosted accounts too, so go above all of them.
  const top = await api.prisma.professionalProfile.aggregate({ _max: { ratingCount: true, completedJobs: true } });
  await api.prisma.professionalProfile.update({ where: { id: pro.professionalId }, data: { ratingAvg: 5, ratingCount: (top._max.ratingCount ?? 0) + 1, completedJobs: (top._max.completedJobs ?? 0) + 1 } });
  const d = await api.ok('/seo/landing?service=mester-reparatii&city=bucuresti');
  expect(d.city).toEqual({ name: 'București', slug: 'bucuresti' });
  expect(d.professionals.some((p: any) => p.id === pro.professionalId)).toBe(true);
  expect(d.stats.professionals).toBeGreaterThan(0);
  expect(d.nearby.length).toBeGreaterThan(0);
  // Far away (Cluj, 30 km radius from București): not listed there.
  const cluj = await api.ok('/seo/landing?service=mester-reparatii&city=cluj-napoca');
  expect(cluj.professionals.some((p: any) => p.id === pro.professionalId)).toBe(false);
  expect((await api.call('/seo/landing?service=nu-exista')).status).toBe(404);
  expect((await api.call('/seo/landing?service=electrician&city=atlantis')).status).toBe(404);
});

it('regulated services show only professionals with the verified qualification (pages and search)', async () => {
  const unqualified = await newProfessional(api, 'No Licence Electrician', 'electrical');
  const page = await api.ok('/seo/landing?service=electrician&city=bucuresti');
  expect(page.professionals.some((p: any) => p.id === unqualified.professionalId)).toBe(false);
  const search = await api.ok('/professionals?category=electrical&pageSize=100');
  expect(search.items.some((p: any) => p.id === unqualified.professionalId)).toBe(false);
  // Once qualified, they appear in search.
  const cat = await api.prisma.serviceCategory.findUniqueOrThrow({ where: { slug: 'electrical' } });
  await api.prisma.verification.create({ data: { professionalId: unqualified.professionalId, type: 'QUALIFICATION', categoryId: cat.id, status: 'APPROVED', documentKey: 'verification/x/doc.pdf', documentName: 'ANRE.pdf' } });
  const after = await api.ok('/professionals?category=electrical&pageSize=100');
  expect(after.items.some((p: any) => p.id === unqualified.professionalId)).toBe(true);
});

it('the sitemap lists service pages and only city pages that have professionals', async () => {
  const pages = await api.ok('/seo/sitemap');
  expect(pages.some((p: any) => p.path === '/servicii/electrician')).toBe(true);
  expect(pages.filter((p: any) => p.path.split('/').length === 4).every((p: any) => p.professionals > 0)).toBe(true);
});
