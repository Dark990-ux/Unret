'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { OfferTemplate, TemplateFields, fieldsFromTemplate, templateBody, templateSummary } from '@/components/offer-templates';
import { DepositPicker } from '@/components/payment';
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, Input, PageHeader, PageLoader, Select, Textarea } from '@/components/ui-exports';
import { ProShell } from '@/components/shell';
import { api } from '@/lib/api';
import { durationLabel, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <ProShell><Templates /></ProShell>;
}

type Draft = TemplateFields & { id?: string; name: string; categoryId: string; durationMinutes: string };
const empty: Draft = { name: '', categoryId: '', price: '', priceType: 'FIXED', description: '', materialsIncluded: false, materialsNote: '', additionalExpenses: '', depositPercent: '', depositNote: '', message: '', durationMinutes: '' };

function Templates() {
  const { t, intl } = useT();
  const list = useApi<OfferTemplate[]>('/offer-templates');
  const me = useApi<{ services: { categoryId: string; categoryName: string }[]; user?: unknown }>('/professionals/me');
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const currency = 'RON';
  const save = async () => {
    if (!d) return;
    setBusy(true); setErr(null);
    try {
      const body = templateBody(d, d.name.trim(), d.categoryId || null, d.durationMinutes ? Number(d.durationMinutes) : null);
      list.setData(await api(d.id ? `/offer-templates/${d.id}` : '/offer-templates', { method: d.id ? 'PATCH' : 'POST', body: { ...body, categoryId: d.categoryId || null } }));
      setD(null);
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const remove = async (x: OfferTemplate) => {
    if (!confirm(t('Delete the template “{name}”?', { name: x.name }))) return;
    list.setData(await api(`/offer-templates/${x.id}`, { method: 'DELETE' }));
  };

  return (
    <>
      <PageHeader title={t('Offer templates')} subtitle={t('Offers you send often, ready in one tap. Pick one above the offer form, adjust if needed, send.')}
        actions={!d && (list.data?.length ?? 0) < 30 ? <Button onClick={() => setD(empty)}>＋ {t('New template')}</Button> : undefined} />
      {d && (
        <Card className="mb-6 space-y-4 p-5" data-testid="template-form">
          <h2 className="font-semibold text-ink dark:text-white">{d.id ? t('Edit template') : t('New template')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Name')} required><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={60} placeholder={t('e.g. Socket replacement')} /></Field>
            <Field label={t('Service')} hint={t('Shown first for requests in this service.')}>
              <Select value={d.categoryId} onChange={(e) => setD({ ...d, categoryId: e.target.value })}>
                <option value="">{t('Any service')}</option>
                {me.data?.services.map((s) => <option key={s.categoryId} value={s.categoryId}>{s.categoryName}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-3">
            <Field label={t('Price ({cur})', { cur: currency })} required><Input type="number" min={0} step="0.01" value={d.price} onChange={(e) => setD({ ...d, price: e.target.value })} /></Field>
            <Field label={t('Type')}><Select value={d.priceType} onChange={(e) => setD({ ...d, priceType: e.target.value })}><option value="FIXED">{t('Fixed price')}</option><option value="ESTIMATED">{t('Estimate')}</option></Select></Field>
            <Field label={t('Usual duration')}>
              <Select value={d.durationMinutes} onChange={(e) => setD({ ...d, durationMinutes: e.target.value })}>
                <option value="">—</option>{[30, 60, 90, 120, 180, 240, 360, 480].map((m) => <option key={m} value={m}>{durationLabel(m, t)}</option>)}
              </Select>
            </Field>
          </div>
          <Field label={t('What is included')} required><Textarea value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} minLength={10} placeholder={t('Describe the work you will do for this price.')} /></Field>
          <Checkbox label={t('Materials included in the price')} checked={d.materialsIncluded} onChange={(e) => setD({ ...d, materialsIncluded: e.target.checked })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Materials notes')}><Input value={d.materialsNote} onChange={(e) => setD({ ...d, materialsNote: e.target.value })} placeholder={t('e.g. customer buys the sockets')} /></Field>
            <Field label={t('Additional expenses')}><Input value={d.additionalExpenses} onChange={(e) => setD({ ...d, additionalExpenses: e.target.value })} placeholder={t('e.g. transport 50 RON outside the city')} /></Field>
          </div>
          <DepositPicker value={d.depositPercent} note={d.depositNote} price={d.price} currency={currency} onChange={(depositPercent, depositNote) => setD({ ...d, depositPercent, depositNote })} />
          <Field label={t('Message to the customer')} hint={t('Optional. Added to new offers.')}><Textarea value={d.message ?? ''} onChange={(e) => setD({ ...d, message: e.target.value })} className="min-h-[70px]" /></Field>
          {err && <Alert>{err}</Alert>}
          <div className="flex gap-2">
            <Button onClick={save} loading={busy} disabled={d.name.trim().length < 2 || !d.price || d.description.trim().length < 10}>{t('Save template')}</Button>
            <Button variant="ghost" onClick={() => setD(null)}>{t('Cancel')}</Button>
          </div>
        </Card>
      )}
      {list.loading ? <PageLoader /> : !list.data?.length ? (
        !d && <Empty icon={<FileText className="h-8 w-8" />} title={t('No templates yet')} text={t('Save offers you send often (e.g. “Socket replacement – 150 lei + materials”) and fill this form in one tap. Use “Save as template” below.')} action={<Button onClick={() => setD(empty)}>＋ {t('New template')}</Button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.data.map((x) => (
            <Card key={x.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-ink dark:text-white">{x.name}</div>
                  <div className="text-sm text-ink-muted">{x.categoryName ?? t('Any service')}</div>
                </div>
                <div className="text-right font-semibold tabular-nums">{x.priceType === 'ESTIMATED' ? '~' : ''}{money(x.priceMinor, currency, intl)}</div>
              </div>
              <p className="line-clamp-2 text-sm text-ink-soft dark:text-white/70">{x.description}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span>{templateSummary(x, t)}</span>
                {x.useCount > 0 && <Badge tone="gray">{t('Used {n}×', { n: x.useCount })}</Badge>}
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setD({ ...fieldsFromTemplate(x), id: x.id, name: x.name, categoryId: x.categoryId ?? '', durationMinutes: x.durationMinutes ? String(x.durationMinutes) : '' })}>{t('Edit')}</Button>
                <Button size="sm" variant="ghost" onClick={() => remove(x)}>{t('Delete')}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
