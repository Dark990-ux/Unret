import { COMPANY } from '@unret/shared';

/** The public address of the website (for canonical links and the sitemap). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || COMPANY.website).replace(/\/$/, '');
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/** Server-side read of public data for search pages; rebuilt at most every hour. */
export async function seoFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${API}/api/v1${path}`, { next: { revalidate: 3600 } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${r.status}`);
    return (await r.json()) as T;
  } catch (e) {
    if ((e as Error).message === '404') return null;
    throw e;
  }
}

export type SeoServiceRow = { categoryId: string; categorySlug: string; name: string; group: string; url: string; title: string; plural: string; description: string | null };
export type SeoPro = { id: string; name: string; headline: string | null; city: string | null; ratingAvg: number; ratingCount: number; completedJobs: number; price: { minor: number; type: string } | null; instantBook: boolean; identity: boolean; business: boolean; avatarUrl: string | null };
export type SeoLanding = {
  service: SeoServiceRow; city: { name: string; slug: string } | null;
  stats: { professionals: number; priceFromMinor: number | null; priceMedianMinor: number | null; hourlyFromMinor: number | null; ratingAvg: number | null; reviews: number; instantBook: number };
  professionals: SeoPro[]; reviews: { overall: number; text: string; date: string; author: string; professionalId: string; professional: string }[];
  cities: { name: string; slug: string; professionals: number }[]; related: { url: string; title: string }[]; nearby: { name: string; slug: string; km: number }[];
};
