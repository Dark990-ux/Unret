'use client';

import { useState } from 'react';
import { Alert, Button, Card, Select } from './ui-exports';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Report = { month: string; currency: string; jobs: number; totals: { grossMinor: number; feeMinor: number; cardFeeMinor: number; refundedMinor: number; netMinor: number }; methods: { method: string; count: number; grossMinor: number; netMinor: number }[]; rows: unknown[] };
const METHOD: Record<string, string> = { TRANSFER: 'Card / transfer', CASH: 'Cash', PLATFORM: 'Through UNRET', DIRECT: 'Direct' };

/** The last 12 months, newest first ("2026-11"). */
export function lastMonths(n = 12) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
}

/** Opens a document link in a new tab (the tab is opened first, so browsers don't block it). */
export async function openDocument(getLink: () => Promise<{ url: string }>, download = false) {
  const w = download ? null : window.open('about:blank', '_blank');
  try {
    const { url } = await getLink();
    if (w) w.location.href = url; else window.location.href = url;
  } catch (e) { w?.close(); throw e; }
}

/** Earnings page: monthly report for the professional and their accountant. */
export function EarningsReportCard() {
  const { t, intl } = useT();
  const months = lastMonths();
  const [month, setMonth] = useState(months[0]);
  const r = useApi<Report>('/documents/earnings', { month });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const label = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(intl, { month: 'long', year: 'numeric' });
  const act = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(what); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: t((e as Error).message) }); } finally { setBusy(null); }
  };
  const cur = r.data?.currency ?? 'RON';
  return (
    <Card className="mb-6 space-y-4 p-5" data-testid="earnings-report">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ink dark:text-white">📊 {t('Monthly report for your accountant')}</h2>
          <p className="text-sm text-ink-muted">{t('Every payment you received in the month, fees, refunds and what reached you, plus your UNRET plan invoices.')}</p>
        </div>
        <Select value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t('Month')} className="w-48">
          {months.map((m) => <option key={m} value={m}>{label(m)}</option>)}
        </Select>
      </div>
      {r.data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-surface-sunk p-3 dark:bg-white/5"><div className="text-xs text-ink-muted">{t('Received')}</div><div className="text-xl font-semibold tabular-nums">{money(r.data.totals.grossMinor, cur, intl)}</div></div>
          <div className="rounded-xl bg-surface-sunk p-3 dark:bg-white/5"><div className="text-xs text-ink-muted">{t('Net to you')}</div><div className="text-xl font-semibold tabular-nums">{money(r.data.totals.netMinor, cur, intl)}</div></div>
          <div className="rounded-xl bg-surface-sunk p-3 dark:bg-white/5"><div className="text-xs text-ink-muted">{t('Jobs with payments')}</div><div className="text-xl font-semibold tabular-nums">{r.data.jobs}</div></div>
        </div>
      )}
      {r.data && r.data.methods.length > 0 && (
        <p className="text-sm text-ink-soft dark:text-white/70">{r.data.methods.map((m) => `${t(METHOD[m.method] ?? m.method)}: ${money(m.grossMinor, cur, intl)}`).join(' · ')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" loading={busy === 'xlsx'} onClick={() => act('xlsx', () => openDocument(() => api('/documents/earnings/link', { body: { month, format: 'xlsx' } }), true))}>⬇️ {t('Excel')}</Button>
        <Button variant="outline" loading={busy === 'html'} onClick={() => act('html', () => openDocument(() => api('/documents/earnings/link', { body: { month, format: 'html' } })))}>🖨️ {t('PDF / print')}</Button>
        <Button variant="outline" loading={busy === 'email'} onClick={() => act('email', async () => { const x = await api<{ email: string }>('/documents/earnings/email', { body: { month } }); setMsg({ ok: true, text: t('Sent to {email}. You can forward it to your accountant.', { email: x.email }) }); })}>✉️ {t('Email it to me')}</Button>
      </div>
      {msg && <Alert tone={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
    </Card>
  );
}
