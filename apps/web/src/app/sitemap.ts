import type { MetadataRoute } from 'next';
import { SITE_URL, seoFetch } from '@/lib/seo';

export const revalidate = 3600;
// Rendered on request (data cached for an hour), so building the site never depends on the API being reachable.
export const dynamic = 'force-dynamic';

/** Public pages for search engines: the main pages, every service, and service + city pages that have professionals. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = (await seoFetch<{ path: string; professionals: number }[]>('/seo/sitemap').catch(() => null)) ?? [];
  const now = new Date();
  const fixed = ['/', '/servicii', '/how-it-works', '/become-a-pro', '/trust', '/help', '/terms', '/privacy', '/cookies'];
  return [
    ...fixed.map((p) => ({ url: `${SITE_URL}${p === '/' ? '' : p}`, lastModified: now, changeFrequency: 'weekly' as const, priority: p === '/' ? 1 : 0.6 })),
    ...pages.filter((p) => p.professionals > 0).map((p) => ({ url: `${SITE_URL}${p.path}`, lastModified: now, changeFrequency: 'daily' as const, priority: p.path.split('/').length > 3 ? 0.8 : 0.7 })),
  ];
}
