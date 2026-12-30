'use client';

import { COMPANY, isPlaceholder } from '@unret/shared';
import { Container } from '@/components/shell';
import { useT } from '@/lib/i18n';
import { useAppConfig } from './beta';

export type LegalSection = { h: string; p?: string[]; list?: string[]; table?: string[][] };

/** A legal page in Romanian or English (follows the site language), with the company details filled in. */
export function LegalDoc({ ro, en, updated, draft }: { ro: { title: string; intro?: string; sections: LegalSection[] }; en: { title: string; intro?: string; sections: LegalSection[] }; updated: string; draft?: boolean }) {
  const { locale } = useT();
  const d = locale === 'ro' ? ro : en;
  const co: Record<string, string> = { ...COMPANY, ...(useAppConfig()?.company ?? {}) };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => co[k] ?? `{${k}}`);
  const missing = Object.values(co).some(isPlaceholder);
  return (
    <Container className="max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight text-ink dark:text-white">{d.title}</h1>
      <p className="mt-1 text-sm text-ink-muted">{locale === 'ro' ? 'Ultima actualizare' : 'Last updated'}: {updated}</p>
      {draft && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200" data-testid="legal-draft">
          {locale === 'ro' ? 'Versiune de lucru: textul trebuie verificat de un avocat înainte de lansare.' : 'Working draft: this text must be reviewed by a lawyer before launch.'}
          {missing && (locale === 'ro' ? ' Datele firmei marcate cu [ ] trebuie completate.' : ' Company details marked with [ ] must be filled in.')}
        </div>
      )}
      {d.intro && <p className="mt-6 leading-relaxed text-ink-soft dark:text-white/80">{fill(d.intro)}</p>}
      {d.sections.map((s, i) => (
        <section key={i} className="mt-8">
          <h2 className="text-lg font-semibold text-ink dark:text-white">{i + 1}. {fill(s.h)}</h2>
          {s.p?.map((x, j) => <p key={j} className="mt-2 leading-relaxed text-ink-soft dark:text-white/80">{fill(x)}</p>)}
          {s.list && <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft dark:text-white/80">{s.list.map((x, j) => <li key={j}>{fill(x)}</li>)}</ul>}
          {s.table && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-surface-line dark:border-white/10">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="bg-surface-sunk text-left dark:bg-white/5">{s.table[0].map((c) => <th key={c} className="px-3 py-2 font-medium">{c}</th>)}</tr></thead>
                <tbody>{s.table.slice(1).map((r, j) => <tr key={j} className="border-t border-surface-line align-top dark:border-white/10">{r.map((c, k) => <td key={k} className={k === 0 ? 'px-3 py-2 font-mono text-xs' : 'px-3 py-2 text-ink-soft dark:text-white/80'}>{fill(c)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </Container>
  );
}
