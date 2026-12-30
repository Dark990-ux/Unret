'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { Alert, Button, Card, Empty, Field, Input, Modal, PageHeader, PageLoader, Select, StatusBadge, Textarea } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { api } from '@/lib/api';
import { dateTime, timeAgo } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><Suspense><Requests /></Suspense></AdminShell>;
}

/**
 * Every posted request. "No offer yet" is the list to watch during the beta: call a professional you know, or
 * write to the customer, before the request is forgotten.
 */
function Requests() {
  const { t, intl, locale } = useT();
  const [q, setQ] = useState('');
  const [state, setState] = useState('none');
  const { data, loading, reload } = useApi<any>('/admin/requests', { q: q || undefined, state: state || undefined, pageSize: 50 });
  const [closing, setClosing] = useState<any | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const close = async () => {
    setBusy(true); setMsg(null);
    try { await api(`/admin/requests/${closing.id}/close`, { body: { note } }); setMsg({ tone: 'green', text: t('Request closed. The customer was told why.') }); setClosing(null); setNote(''); reload(); }
    catch (e) { setMsg({ tone: 'red', text: (e as Error).message }); } finally { setBusy(false); }
  };
  const day = 864e5;
  return (
    <>
      <PageHeader title={t('Requests')} subtitle={t('What customers asked for. Requests with no offer yet need help first: tell a professional about them, or write to the customer.')} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search: title, city, customer, ID')} className="max-w-sm" aria-label={t('Search')} />
        <Select value={state} onChange={(e) => setState(e.target.value)} className="max-w-[220px]" aria-label={t('Show')}>
          <option value="none">{t('No offer yet')}</option>
          <option value="waiting">{t('Open (waiting for a choice)')}</option>
          <option value="hired">{t('Professional hired')}</option>
          <option value="closed">{t('Cancelled or expired')}</option>
          <option value="">{t('All')}</option>
        </Select>
      </div>
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {loading || !data ? <PageLoader /> : !data.items.length ? <Empty title={state === 'none' ? t('Every open request has at least one offer') : t('No requests found')} /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm" data-testid="requests-table">
            <thead><tr className="border-b border-surface-line text-left text-ink-muted dark:border-white/10">{['Request', 'Service', 'City', 'Customer', 'Offers', 'Posted', ''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h ? t(h) : <span className="sr-only">{t('Actions')}</span>}</th>)}</tr></thead>
            <tbody>
              {data.items.map((r: any) => {
                const open = ['PUBLISHED', 'OFFERS_RECEIVED'].includes(r.status);
                const late = open && r.offers === 0 && Date.now() - new Date(r.publishedAt).getTime() > day;
                return (
                  <tr key={r.id} className="border-b border-surface-line last:border-0 dark:border-white/10">
                    <td className="max-w-[240px] px-4 py-2.5"><Link href={`/requests/${r.id}`} className="block truncate text-brand-700 hover:underline">{r.title}</Link><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-2.5">{r.categoryNames?.[locale] ?? r.categoryNames?.ro ?? r.category}</td>
                    <td className="px-4 py-2.5">{r.city ?? '—'}</td>
                    <td className="px-4 py-2.5"><Link href={`/admin/users/${r.customer.id}`} className="hover:underline">{r.customer.name}</Link></td>
                    <td className="px-4 py-2.5 tabular-nums">{r.offers}</td>
                    <td className={`whitespace-nowrap px-4 py-2.5 ${late ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-ink-muted'}`} title={dateTime(r.publishedAt, intl)}>{late ? '⚠️ ' : ''}{timeAgo(r.publishedAt, intl)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">{open && <Button size="sm" variant="ghost" onClick={() => { setMsg(null); setClosing(r); }}>{t('Close')}</Button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <Modal open={!!closing} onClose={() => setClosing(null)} title={t('Close this request?')}>
        {closing && (
          <div className="space-y-4">
            <p className="text-sm"><b>{closing.title}</b> · {closing.customer.name}</p>
            <p className="text-sm text-ink-soft">{t('Use it for spam, duplicates or requests UNRET cannot serve. Offers waiting on it expire.')}</p>
            <Field label={t('Explanation for the customer')} required><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. We do not have professionals for this service in your city yet.')} /></Field>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setClosing(null)}>{t('Back')}</Button><Button variant="danger" loading={busy} disabled={note.trim().length < 5} onClick={close}>{t('Close request')}</Button></div>
          </div>
        )}
      </Modal>
    </>
  );
}
