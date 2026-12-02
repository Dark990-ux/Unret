import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE_URL, SeoServiceRow, seoFetch } from '@/lib/seo';

export const revalidate = 3600;
// Rendered on request (data cached for an hour), so building the site never depends on the API being reachable.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Toate serviciile — profesioniști verificați în orașul tău',
  description: 'Electricieni, instalatori, firme de curățenie, meditații, reparații auto și peste 80 de alte servicii. Postezi gratuit cererea și primești oferte de la profesioniști verificați.',
  alternates: { canonical: `${SITE_URL}/servicii` },
};

/** Index of all services (links to each service page, then to each city). */
export default async function Page() {
  const services = (await seoFetch<SeoServiceRow[]>('/seo/services')) ?? [];
  const groups = [...new Set(services.map((s) => s.group))];
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight text-ink dark:text-white">Toate serviciile</h1>
        <p className="max-w-2xl text-ink-soft dark:text-white/75">Alege serviciul și orașul: vezi profesioniștii, prețurile și recenziile, apoi postezi gratuit cererea și primești oferte.</p>
      </header>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <section key={g} className="rounded-2xl border border-surface-line bg-white p-5 dark:border-white/10 dark:bg-white/5">
            <h2 className="mb-3 font-semibold text-ink dark:text-white">{g}</h2>
            <ul className="space-y-1.5 text-sm">
              {services.filter((s) => s.group === g).map((s) => <li key={s.url}><Link href={`/servicii/${s.url}`} className="text-brand-700 hover:underline dark:text-brand-300">{s.title}</Link></li>)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
