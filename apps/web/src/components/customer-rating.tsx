'use client';

import { CUSTOMER_FLAG_LABELS, CUSTOMER_TAG_LABELS } from '@unret/shared';
import { useState } from 'react';
import { Alert, Button, Card, Textarea, cx } from './ui-exports';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useT } from '@/lib/i18n';

type Summary = { completedJobs: number; ratings: number; average: number | null; praise: { tag: string; count: number }[]; warnings: { flag: string; count: number }[] };

/** Professional's request page: how other professionals found this customer (summary only). */
export function CustomerSummary({ s, memberSince }: { s?: Summary; memberSince?: string }) {
  const { t, intl } = useT();
  if (!s) return null;
  return (
    <div className="space-y-2 rounded-xl bg-surface-sunk p-3 text-sm dark:bg-white/5" data-testid="customer-summary">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-ink dark:text-white">{t('About this customer')}</span>
        {s.average !== null ? <span>★ {s.average.toFixed(1)} <span className="text-ink-muted">({t('from {n} professionals', { n: s.ratings })})</span></span> : <span className="text-ink-muted">{s.ratings ? t('Not enough ratings yet') : t('No ratings yet')}</span>}
        <span className="text-ink-muted">· {t('{n} jobs completed', { n: s.completedJobs })}{memberSince ? ` · ${t('member since {date}', { date: date(memberSince, intl) })}` : ''}</span>
      </div>
      {s.praise.length > 0 && <div className="flex flex-wrap gap-1.5">{s.praise.map((p) => <span key={p.tag} className="rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-800 dark:bg-green-500/10 dark:text-green-300">{CUSTOMER_TAG_LABELS[p.tag]?.icon} {t(CUSTOMER_TAG_LABELS[p.tag]?.label ?? p.tag)} · {p.count}</span>)}</div>}
      {s.warnings.length > 0 && <Alert tone="amber">{s.warnings.map((w) => `${CUSTOMER_FLAG_LABELS[w.flag]?.icon} ${t(CUSTOMER_FLAG_LABELS[w.flag]?.label ?? w.flag)} (${t('reported by {n} professionals', { n: w.count })})`).join(' · ')}</Alert>}
    </div>
  );
}

/** Job page (professional): rate the customer privately after the job. */
export function RateCustomerCard({ jobId, customerName, onDone }: { jobId: string; customerName: string; onDone: () => void }) {
  const { t } = useT();
  const [overall, setOverall] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [flags, setFlags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const send = async () => {
    setBusy(true); setErr(null);
    try { await api(`/jobs/${jobId}/rate-customer`, { body: { overall, tags, flags, note: note.trim() || undefined } }); onDone(); }
    catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const chip = (on: boolean, good: boolean) => cx('rounded-full border px-3 py-1 text-sm', on ? (good ? 'border-green-600 bg-green-50 text-green-800 dark:bg-green-500/10 dark:text-green-200' : 'border-amber-600 bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200') : 'border-surface-line text-ink-soft dark:border-white/15 dark:text-white/70');
  return (
    <Card className="space-y-4 p-5 sm:p-6" data-testid="rate-customer">
      <div>
        <h2 className="font-semibold text-ink dark:text-white">🔒 {t('How was working with {name}?', { name: customerName })}</h2>
        <p className="text-sm text-ink-muted">{t('Private: the customer never sees it. Other professionals see only a summary from several ratings, which helps everyone avoid bad experiences.')}</p>
      </div>
      <div className="flex gap-1" role="radiogroup" aria-label={t('Rating')}>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={overall === n} aria-label={`${n}`} onClick={() => setOverall(n)} className={cx('text-3xl', n <= overall ? 'text-amber-400' : 'text-surface-line dark:text-white/20')}>★</button>)}
      </div>
      <div className="space-y-2">
        <div className="text-sm font-medium text-ink dark:text-white">{t('What went well?')}</div>
        <div className="flex flex-wrap gap-2">{Object.entries(CUSTOMER_TAG_LABELS).map(([k, v]) => <button key={k} type="button" aria-pressed={tags.includes(k)} onClick={() => toggle(tags, setTags, k)} className={chip(tags.includes(k), true)}>{v.icon} {t(v.label)}</button>)}</div>
      </div>
      <div className="space-y-2">
        <div className="text-sm font-medium text-ink dark:text-white">{t('Any problem?')}</div>
        <div className="flex flex-wrap gap-2">{Object.entries(CUSTOMER_FLAG_LABELS).map(([k, v]) => <button key={k} type="button" aria-pressed={flags.includes(k)} onClick={() => toggle(flags, setFlags, k)} className={chip(flags.includes(k), false)}>{v.icon} {t(v.label)}</button>)}</div>
        {flags.includes('rude') && <p className="text-xs text-ink-muted">{t('The UNRET team will look into it.')}</p>}
      </div>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={t('Note for the UNRET team only (optional)')} className="min-h-[70px]" />
      {err && <Alert>{err}</Alert>}
      <Button onClick={send} loading={busy} disabled={!overall}>{t('Save rating')}</Button>
    </Card>
  );
}
