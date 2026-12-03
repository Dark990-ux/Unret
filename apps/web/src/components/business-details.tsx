'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input } from './ui-exports';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Billing = { billingName: string | null; billingVatCode: string | null; billingAddress: string | null; billingCity: string | null; billingCounty: string | null; suggestedName: string; suggestedCity: string | null; complete: boolean };

/** Earnings page: the business details shown on work statements and monthly reports. */
export function BusinessDetailsCard() {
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
        <h2 className="font-semibold text-ink dark:text-white">🧾 {t('Business details')}</h2>
        <p className="text-sm text-ink-muted">{t('Shown on your work statements and monthly reports. For a company or PFA, write the registered name and the CUI.')}</p>
      </div>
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
      <Button onClick={save} loading={busy} disabled={!f.billingName.trim() || !f.billingAddress.trim() || !f.billingCity.trim() || !f.billingCounty.trim()}>{t('Save business details')}</Button>
    </Card>
  );
}
