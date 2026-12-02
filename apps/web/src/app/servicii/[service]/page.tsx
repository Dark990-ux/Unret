import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SeoLandingView } from '@/components/seo-landing';
import { SeoLanding, SITE_URL, seoFetch } from '@/lib/seo';

export const revalidate = 3600;
type P = { params: Promise<{ service: string }> };
const load = (p: Awaited<P['params']>) => seoFetch<SeoLanding>(`/seo/landing?service=${encodeURIComponent(p.service)}`);

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const d = await load(await params);
  if (!d) return { title: 'Pagină negăsită', robots: { index: false } };
  const title = `${d.service.title} — găsește ${d.service.plural} verificați în orașul tău`;
  const description = `${d.service.title} în toată România: ${d.stats.professionals} ${d.service.plural} cu recenzii verificate. Alege orașul, postează cererea gratuit și compari oferte.`;
  const url = `${SITE_URL}/servicii/${d.service.url}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, siteName: 'UNRET', locale: 'ro_RO', type: 'website' }, robots: d.stats.professionals ? undefined : { index: false, follow: true } };
}

export default async function Page({ params }: P) {
  const d = await load(await params);
  if (!d) notFound();
  return <SeoLandingView d={d} />;
}
