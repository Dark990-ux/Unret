import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SeoLandingView } from '@/components/seo-landing';
import { SeoLanding, SITE_URL, seoFetch } from '@/lib/seo';

export const revalidate = 3600;
type P = { params: Promise<{ service: string; city: string }> };
const load = (p: Awaited<P['params']>) => seoFetch<SeoLanding>(`/seo/landing?service=${encodeURIComponent(p.service)}&city=${encodeURIComponent(p.city)}`);

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const d = await load(await params);
  if (!d || !d.city) return { title: 'Pagină negăsită', robots: { index: false } };
  const n = d.stats.professionals;
  const title = `${d.service.title} în ${d.city.name}${n ? ` — ${n} ${n === 1 ? 'profesionist' : d.service.plural}` : ''}`;
  const description = n
    ? `Găsește ${d.service.title.toLowerCase()} în ${d.city.name}: ${n} ${d.service.plural} cu recenzii verificate${d.stats.priceFromMinor ? `, prețuri de la ${Math.round(d.stats.priceFromMinor / 100)} lei` : ''}. Primești oferte gratuit și compari înainte să alegi.`
    : `Ai nevoie de ${d.service.title.toLowerCase()} în ${d.city.name}? Postează gratuit cererea pe UNRET și primești oferte de la profesioniști din zonă.`;
  const url = `${SITE_URL}/servicii/${d.service.url}/${d.city.slug}`;
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, siteName: 'UNRET', locale: 'ro_RO', type: 'website' },
    // Pages without professionals yet are shown to visitors but kept out of search results.
    robots: n ? { index: true, follow: true } : { index: false, follow: true },
  };
}

export default async function Page({ params }: P) {
  const d = await load(await params);
  if (!d || !d.city) notFound();
  return <SeoLandingView d={d} />;
}
