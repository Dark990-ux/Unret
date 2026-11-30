'use client';

import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input } from './ui-exports';
import { api } from '@/lib/api';
import { date, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Billing = { billingName: string | null; billingVatCode: string | null; billingAddress: string | null; billingCity: string | null; billingCounty: string | null; suggestedName: string; suggestedCity: string | null; complete: boolean };
type Invoice = { id: string; status: 'PENDING' | 'ISSUED' | 'FAILED' | 'CANCELLED'; series: string | null; number: string | null; issuedAt: string | null; createdAt: string; description: string; grossMinor: number; vatMinor: number; vatRate: number; currency: string; test: boolean };

/** Plans page: who the invoices are made out to (needed for e-Factura). */
export function BillingCard() {
  const { t } = useT();
  const b = useApi<Billing>('/professionals/me/billing');
  const [f, setF] = useState({ billingName: '', billingVatCode: '', billingAddress: '', billingCity: '', billingCounty: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (b.data) setF({ billingName: b.data.billingName ?? b.data.suggestedName, billingVatCode: b.data.billingVatCode ?? '', billingAddress: b.data.billingAddress ?? '', billingCity: b.data.billingCity ?? b.data.suggestedCity ?? '', billingCounty: b.data.billingCounty ?? '' });
  }, [b.data]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try { b.setData(await api('/professionals/me/billing', { method: 'PUT', body: { ...f, billingVatCode: f.billingVatCode || undefined } })); setMsg({ ok: true, text: t('Saved.') }); }
    catch (e) { setMsg({ ok: false, text: t((e as Error).message) }); } finally { setBusy(false); }
  };
  if (!b.data) return null;
  return (
    <Card id="billing" className="space-y-4 p-5" data-testid="billing">
      <div>
        <h2 className="font-semibold text-ink dark:text-white">🧾 {t('Billing details')}</h2>
        <p className="text-sm text-ink-muted">{t('Your plan invoices are made out to these details. For a company or PFA, write the registered name and the CUI.')}</p>
      </div>
      {!b.data.complete && <Alert tone="amber">{t('Please fill in your billing details so your invoices are correct.')}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Name or company')} required><Input value={f.billingName} onChange={(e) => setF({ ...f, billingName: e.target.value })} maxLength={200} /></Field>
        <Field label={t('CUI (companies and PFAs)')}><Input value={f.billingVatCode} onChange={(e) => setF({ ...f, billingVatCode: e.target.value })} maxLength={20} placeholder="RO12345678" /></Field>
        <Field label={t('Address')} required><Input value={f.billingAddress} onChange={(e) => setF({ ...f, billingAddress: e.target.value })} maxLength={300} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('City')} required><Input value={f.billingCity} onChange={(e) => setF({ ...f, billingCity: e.target.value })} maxLength={120} /></Field>
          <Field label={t('County')} required><Input value={f.billingCounty} onChange={(e) => setF({ ...f, billingCounty: e.target.value })} maxLength={60} /></Field>
        </div>
      </div>
      {msg && <Alert tone={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
      <Button onClick={save} loading={busy} disabled={!f.billingName.trim() || !f.billingAddress.trim() || !f.billingCity.trim() || !f.billingCounty.trim()}>{t('Save billing details')}</Button>
    </Card>
  );
}

export function InvoicesCard() {
  const { t, intl } = useT();
  const list = useApi<Invoice[]>('/invoices/mine');
  if (!list.data?.length) return null;
  return (
    <Card className="space-y-3 p-5" data-testid="invoices">
      <h2 className="font-semibold text-ink dark:text-white">{t('Invoices')}</h2>
      <ul className="divide-y divide-surface-line dark:divide-white/10">
        {list.data.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium text-ink dark:text-white">{i.series && i.number ? `${i.series} ${i.number}` : t('Being issued')} {i.test && <Badge tone="gray">{t('test, not a fiscal invoice')}</Badge>}</div>
              <div className="text-ink-muted">{i.description}</div>
            </div>
            <div className="text-right">
              <div className="font-semibold tabular-nums">{money(i.grossMinor, i.currency, intl)}</div>
              <div className="text-xs text-ink-muted">{i.vatMinor ? t('incl. VAT {r}%: {v}', { r: i.vatRate, v: money(i.vatMinor, i.currency, intl) }) : ''} {date(i.issuedAt ?? i.createdAt, intl)}</div>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-muted">{t('Invoices are also sent to ANAF e-Factura. You will be able to download the PDF here once the invoicing service is connected.')}</p>
    </Card>
  );
}
