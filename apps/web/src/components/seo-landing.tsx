import Link from 'next/link';
import { formatMoney } from '@unret/shared';
import type { SeoLanding } from '@/lib/seo';
import { SITE_URL } from '@/lib/seo';

/**
 * Public search page, rendered on the server in Romanian so search engines read it:
 * "Electrician în Cluj-Napoca" — professionals, prices, reviews, questions and links to nearby pages.
 */
const lei = (minor: number) => formatMoney(minor, 'RON', 'ro-RO');
const stars = (n: number) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));

export function faq(d: SeoLanding) {
  const where = d.city ? ` în ${d.city.name}` : ' în România';
  const s = d.stats;
  const price = s.priceFromMinor || s.hourlyFromMinor
    ? `Pe UNRET, prețurile afișate de ${d.service.plural}${where} pornesc de la ${s.priceFromMinor ? lei(s.priceFromMinor) : `${lei(s.hourlyFromMinor!)} pe oră`}${s.priceMedianMinor ? ` (prețul obișnuit: în jur de ${lei(s.priceMedianMinor)})` : ''}. Prețul exact îl primești în ofertă, pentru lucrarea ta, și îl compari cu alte oferte înainte să alegi.`
    : `Prețul depinde de lucrare. Descrie ce ai nevoie, iar ${d.service.plural}${where} îți trimit oferte cu preț; le compari și alegi, fără nicio obligație.`;
  return [
    { q: `Cât costă ${d.service.title.toLowerCase()}${where}?`, a: price },
    { q: `Cum găsesc ${d.service.title.toLowerCase()} de încredere${where}?`, a: 'Pe UNRET vezi recenzii lăsate doar de clienți care au finalizat o lucrare, insignele de identitate, firmă și calificare verificate de echipa noastră, câte lucrări a făcut fiecare și cât de repede răspunde. Compari ofertele una lângă alta, iar plata prin UNRET este păstrată în siguranță până la finalizarea lucrării.' },
    { q: 'Cât de repede primesc oferte?', a: 'De obicei în câteva ore. Cererea ajunge la profesioniștii potriviți din zona ta, care îți răspund cu preț și dată. Unii profesioniști pot fi rezervați direct, la preț fix, fără să aștepți oferte.' },
    { q: 'Costă ceva să postez o cerere?', a: 'Nu. Postarea cererii și primirea ofertelor sunt gratuite și fără obligații. Plătești doar lucrarea, profesionistului ales.' },
  ];
}

export function SeoLandingView({ d }: { d: SeoLanding }) {
  const where = d.city ? ` în ${d.city.name}` : ' în România';
  const h1 = `${d.service.title}${where}`;
  const s = d.stats;
  const path = `/servicii/${d.service.url}${d.city ? `/${d.city.slug}` : ''}`;
  const requestHref = `/requests/new?category=${d.service.categoryId}`;
  const questions = faq(d);
  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Servicii', item: `${SITE_URL}/servicii` },
      { '@type': 'ListItem', position: 2, name: d.service.title, item: `${SITE_URL}/servicii/${d.service.url}` },
      ...(d.city ? [{ '@type': 'ListItem', position: 3, name: d.city.name, item: `${SITE_URL}${path}` }] : []),
    ] },
    { '@context': 'https://schema.org', '@type': 'ItemList', name: h1, itemListElement: d.professionals.map((p, i) => ({
      '@type': 'ListItem', position: i + 1, item: { '@type': 'ProfessionalService', name: p.name, url: `${SITE_URL}/pros/${p.id}`, ...(p.city ? { address: { '@type': 'PostalAddress', addressLocality: p.city, addressCountry: 'RO' } } : {}),
        ...(p.ratingCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg.toFixed(1), reviewCount: p.ratingCount } } : {}) },
    })) },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: questions.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) },
  ];
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <nav aria-label="Navigare" className="text-sm text-ink-muted">
        <Link href="/servicii" className="hover:underline">Servicii</Link> › {d.city ? <><Link href={`/servicii/${d.service.url}`} className="hover:underline">{d.service.title}</Link> › <span>{d.city.name}</span></> : <span>{d.service.title}</span>}
      </nav>

      <header className="grid gap-6 rounded-3xl bg-brand-700 p-6 text-white sm:p-10 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{h1}</h1>
          <p className="max-w-2xl text-white/85">
            {s.professionals > 0
              ? `${s.professionals} ${s.professionals === 1 ? 'profesionist disponibil' : `${d.service.plural} disponibili`}${where}${s.ratingAvg ? `, cu nota medie ${s.ratingAvg.toFixed(1)} din ${s.reviews} recenzii verificate` : ''}. Descrie lucrarea gratuit și primești oferte cu preț, pe care le compari înainte să alegi.`
              : `Descrie gratuit lucrarea de care ai nevoie${where}: cererea ta ajunge la ${d.service.plural} din zonă, care îți trimit oferte cu preț.`}
          </p>
          {d.service.description && <p className="max-w-2xl text-sm text-white/70">{d.service.description}</p>}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
          <Link href={requestHref} className="rounded-xl bg-accent-500 px-5 py-3 text-center font-semibold text-accent-ink hover:bg-accent-400">Cere oferte gratuit</Link>
          <Link href={`/search?category=${d.service.categorySlug}${d.city ? `&city=${encodeURIComponent(d.city.name)}` : ''}`} className="rounded-xl border border-white/30 px-5 py-3 text-center font-medium hover:bg-white/10">Vezi toți profesioniștii</Link>
        </div>
      </header>

      {s.professionals > 0 && (
        <section className="grid gap-3 sm:grid-cols-4" aria-label="Pe scurt">
          {[
            ['Profesioniști', String(s.professionals)],
            ['Preț de la', s.priceFromMinor ? lei(s.priceFromMinor) : s.hourlyFromMinor ? `${lei(s.hourlyFromMinor)}/oră` : 'la ofertă'],
            ['Nota medie', s.ratingAvg ? `${s.ratingAvg.toFixed(1)} ★` : '—'],
            ['Rezervare directă', s.instantBook ? `${s.instantBook} disponibili` : 'prin ofertă'],
          ].map(([k, v]) => <div key={k} className="rounded-2xl border border-surface-line bg-white p-4 dark:border-white/10 dark:bg-white/5"><div className="text-xs text-ink-muted">{k}</div><div className="text-xl font-semibold text-ink dark:text-white">{v}</div></div>)}
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink dark:text-white">{d.professionals.length ? `${d.service.title}${where}: profesioniști recomandați` : `Încă nu sunt ${d.service.plural} listați${where}`}</h2>
        {d.professionals.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {d.professionals.map((p) => (
              <li key={p.id}>
                <Link href={`/pros/${p.id}`} className="flex h-full gap-3 rounded-2xl border border-surface-line bg-white p-4 hover:shadow-md dark:border-white/10 dark:bg-white/5">
                  {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 shrink-0 rounded-full object-cover" /> : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">{p.name.slice(0, 2).toUpperCase()}</div>}
                  <div className="min-w-0 space-y-1 text-sm">
                    <div className="font-semibold text-ink dark:text-white">{p.name}</div>
                    {p.headline && <div className="line-clamp-2 text-ink-soft dark:text-white/70">{p.headline}</div>}
                    <div className="text-ink-muted">{p.ratingCount ? <><span className="text-amber-500">{stars(p.ratingAvg)}</span> {p.ratingAvg.toFixed(1)} ({p.ratingCount})</> : 'Profesionist nou'}{p.completedJobs ? ` · ${p.completedJobs} lucrări` : ''}</div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {p.price && <span className="rounded-full bg-surface-sunk px-2 py-0.5 dark:bg-white/10">{p.price.type === 'HOURLY' ? `${lei(p.price.minor)}/oră` : `${p.price.type === 'ESTIMATE' ? 'de la ' : ''}${lei(p.price.minor)}`}</span>}
                      {p.instantBook && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-900">⚡ Rezervare directă</span>}
                      {p.identity && <span className="rounded-full bg-green-50 px-2 py-0.5 text-green-800">✓ Identitate verificată</span>}
                      {p.business && <span className="rounded-full bg-green-50 px-2 py-0.5 text-green-800">✓ Firmă verificată</span>}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-ink-soft dark:text-white/70">Postează cererea: îi anunțăm pe {d.service.plural} din zonele apropiate și pe cei care se înscriu în curând.</p>}
      </section>

      {d.reviews.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink dark:text-white">Ce spun clienții</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {d.reviews.map((r, i) => (
              <li key={i} className="rounded-2xl border border-surface-line bg-white p-4 text-sm dark:border-white/10 dark:bg-white/5">
                <div className="text-amber-500">{stars(r.overall)}</div>
                <p className="mt-1 text-ink-soft dark:text-white/80">„{r.text}”</p>
                <p className="mt-2 text-xs text-ink-muted">{r.author}, despre <Link href={`/pros/${r.professionalId}`} className="underline">{r.professional}</Link> · recenzie după o lucrare finalizată</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-6 rounded-3xl bg-surface-sunk p-6 dark:bg-white/5 md:grid-cols-3">
        {[['1', 'Descrie lucrarea', 'Spune ce ai nevoie și când. Durează două minute și e gratuit.'], ['2', 'Primești oferte', 'Profesioniștii din zonă îți trimit preț și dată. Le compari una lângă alta.'], ['3', 'Alegi și plătești sigur', 'Plata prin UNRET este păstrată până la finalizare. Lași o recenzie la final.']].map(([n, tt, x]) => (
          <div key={n}><div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 font-semibold text-white">{n}</div><div className="font-semibold text-ink dark:text-white">{tt}</div><p className="text-sm text-ink-soft dark:text-white/70">{x}</p></div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-ink dark:text-white">Întrebări frecvente</h2>
        {questions.map((x) => (
          <details key={x.q} className="rounded-2xl border border-surface-line bg-white p-4 dark:border-white/10 dark:bg-white/5">
            <summary className="cursor-pointer font-medium text-ink dark:text-white">{x.q}</summary>
            <p className="mt-2 text-sm text-ink-soft dark:text-white/75">{x.a}</p>
          </details>
        ))}
      </section>

      {d.cities.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-ink dark:text-white">{d.service.title} pe orașe</h2>
          <ul className="flex flex-wrap gap-2">
            {d.cities.map((c) => <li key={c.slug}><Link href={`/servicii/${d.service.url}/${c.slug}`} className="inline-block rounded-full border border-surface-line px-3 py-1.5 text-sm hover:bg-surface-sunk dark:border-white/15">{d.service.title} {c.name}{c.professionals ? <span className="text-ink-muted"> · {c.professionals}</span> : null}</Link></li>)}
          </ul>
        </section>
      )}

      <section className="grid gap-6 md:grid-cols-2">
        {d.nearby.length > 0 && (
          <div className="space-y-2">
            <h2 className="font-semibold text-ink dark:text-white">{d.service.title} în apropiere</h2>
            <ul className="flex flex-wrap gap-2">{d.nearby.map((c) => <li key={c.slug}><Link href={`/servicii/${d.service.url}/${c.slug}`} className="inline-block rounded-full border border-surface-line px-3 py-1.5 text-sm hover:bg-surface-sunk dark:border-white/15">{c.name}</Link></li>)}</ul>
          </div>
        )}
        {d.related.length > 0 && (
          <div className="space-y-2">
            <h2 className="font-semibold text-ink dark:text-white">Servicii înrudite{where}</h2>
            <ul className="flex flex-wrap gap-2">{d.related.map((r) => <li key={r.url}><Link href={`/servicii/${r.url}${d.city ? `/${d.city.slug}` : ''}`} className="inline-block rounded-full border border-surface-line px-3 py-1.5 text-sm hover:bg-surface-sunk dark:border-white/15">{r.title}</Link></li>)}</ul>
          </div>
        )}
      </section>

      <div className="rounded-3xl border border-brand-200 bg-brand-50 p-6 text-center dark:border-brand-900 dark:bg-brand-950/40">
        <p className="text-lg font-semibold text-ink dark:text-white">Ai nevoie de {d.service.title.toLowerCase()}{where}?</p>
        <p className="mb-4 text-sm text-ink-soft dark:text-white/70">Gratuit, fără obligații. Primești oferte și alegi tu.</p>
        <Link href={requestHref} className="inline-block rounded-xl bg-brand-700 px-6 py-3 font-semibold text-white hover:bg-brand-800">Postează cererea</Link>
      </div>
    </div>
  );
}
