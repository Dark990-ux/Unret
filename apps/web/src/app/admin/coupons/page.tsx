'use client';

import { useState } from 'react';
import { Alert, Badge, Button, Card, Checkbox, Field, Input, PageHeader, PageLoader } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { api } from '@/lib/api';
import { date, majorToMinor, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><Coupons /></AdminShell>;
}

type Coupon = { id: string; code: string; title: string; percentOff: number | null; amountOffMinor: number | null; maxDiscountMinor: number | null; minAmountMinor: number | null; firstJobOnly: boolean; autoApply: boolean; startsAt: string | null; endsAt: string | null; maxRedemptions: number | null; perUserLimit: number; active: boolean; used: number; costMinor: number };
const empty = { code: '', title: '', kind: 'percent', value: '10', max: '', min: '', firstJobOnly: false, autoApply: false, startsAt: '', endsAt: '', maxRedemptions: '', perUserLimit: '1' };

/** Discount codes. UNRET pays every discount out of its fee; professionals always get the full price. */
function Coupons() {
  const { t, intl } = useT();
  const list = useApi<Coupon[]>('/admin/coupons');
  const [f, setF] = useState<typeof empty | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f) return;
    setBusy(true); setErr(null);
    try {
      await api('/admin/coupons', { body: {
        code: f.code.trim(), title: f.title.trim(),
        ...(f.kind === 'percent' ? { percentOff: Number(f.value) } : { amountOffMinor: majorToMinor(f.value) }),
        maxDiscountMinor: f.max ? majorToMinor(f.max) : undefined, minAmountMinor: f.min ? majorToMinor(f.min) : undefined,
        firstJobOnly: f.firstJobOnly, autoApply: f.autoApply, startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined, endsAt: f.endsAt ? new Date(`${f.endsAt}T23:59:59`).toISOString() : undefined,
        maxRedemptions: f.maxRedemptions ? Number(f.maxRedemptions) : undefined, perUserLimit: Number(f.perUserLimit) || 1,
      } });
      setF(null); list.reload();
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const toggle = async (c: Coupon) => { await api(`/admin/coupons/${c.id}`, { method: 'PATCH', body: { active: !c.active } }); list.reload(); };
  const total = (list.data ?? []).reduce((a, c) => a + c.costMinor, 0);
  return (
    <>
      <PageHeader title={t('Discount codes')} subtitle={t('Discounts for customers who pay through UNRET. UNRET pays them out of its fee, so professionals always get the full price; a discount is never larger than UNRET’s fee on that payment.')}
        actions={!f ? <Button onClick={() => { setErr(null); setF(empty); }}>＋ {t('New code')}</Button> : undefined} />
      {f && (
        <Card className="mb-6 space-y-4 p-5" data-testid="coupon-form">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Code')} hint={t('What customers type, e.g. PRIMAVARA10')}><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} maxLength={30} /></Field>
            <Field label={t('Shown to customers')}><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} placeholder="-10% de primăvară" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label={t('Type')}><select className="h-10 w-full rounded-xl border border-surface-line bg-white px-3 dark:border-white/15 dark:bg-white/5" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="percent">{t('Percent')}</option><option value="amount">{t('Amount (lei)')}</option></select></Field>
            <Field label={f.kind === 'percent' ? '%' : 'lei'}><Input type="number" min={1} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
            <Field label={t('Maximum discount (lei)')}><Input type="number" min={1} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></Field>
            <Field label={t('Minimum payment (lei)')}><Input type="number" min={0} value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label={t('From')}><Input type="date" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
            <Field label={t('Until')}><Input type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
            <Field label={t('Uses in total')} hint={t('Empty = no limit')}><Input type="number" min={1} value={f.maxRedemptions} onChange={(e) => setF({ ...f, maxRedemptions: e.target.value })} /></Field>
            <Field label={t('Uses per customer')}><Input type="number" min={1} value={f.perUserLimit} onChange={(e) => setF({ ...f, perUserLimit: e.target.value })} /></Field>
          </div>
          <Checkbox label={t('Only for a customer’s first paid job')} checked={f.firstJobOnly} onChange={(e) => setF({ ...f, firstJobOnly: e.target.checked })} />
          <Checkbox label={t('Apply by itself to customers who qualify (no code needed)')} checked={f.autoApply} onChange={(e) => setF({ ...f, autoApply: e.target.checked })} />
          {err && <Alert>{err}</Alert>}
          <div className="flex gap-2"><Button onClick={save} loading={busy} disabled={f.code.length < 3 || f.title.trim().length < 3 || !Number(f.value)}>{t('Create code')}</Button><Button variant="ghost" onClick={() => setF(null)}>{t('Cancel')}</Button></div>
        </Card>
      )}
      {list.loading ? <PageLoader /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-surface-line text-left text-xs text-ink-muted dark:border-white/10"><th className="p-3">{t('Code')}</th><th className="p-3">{t('Discount')}</th><th className="p-3">{t('Rules')}</th><th className="p-3 text-right">{t('Used')}</th><th className="p-3 text-right">{t('Cost to UNRET')}</th><th className="p-3"><span className="sr-only">{t('Actions')}</span></th></tr></thead>
            <tbody>
              {list.data?.map((c) => (
                <tr key={c.id} className="border-b border-surface-line last:border-0 dark:border-white/10">
                  <td className="p-3"><div className="font-mono font-semibold">{c.code}</div><div className="text-xs text-ink-muted">{c.title}</div></td>
                  <td className="p-3">{c.percentOff ? `${c.percentOff}%` : money(c.amountOffMinor, 'RON', intl)}{c.maxDiscountMinor ? <span className="text-xs text-ink-muted"> · max {money(c.maxDiscountMinor, 'RON', intl)}</span> : null}</td>
                  <td className="space-x-1 p-3 text-xs">
                    {c.autoApply && <Badge tone="blue">{t('automatic')}</Badge>}{c.firstJobOnly && <Badge tone="gray">{t('first job')}</Badge>}
                    {c.endsAt && <span className="text-ink-muted">{t('until {date}', { date: date(c.endsAt, intl) })}</span>}
                    {c.maxRedemptions && <span className="text-ink-muted">· {c.maxRedemptions} {t('uses')}</span>}
                  </td>
                  <td className="p-3 text-right tabular-nums">{c.used}</td>
                  <td className="p-3 text-right tabular-nums">{money(c.costMinor, 'RON', intl)}</td>
                  <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => toggle(c)}>{c.active ? t('Stop') : t('Turn on')}</Button>{!c.active && <Badge tone="gray">{t('stopped')}</Badge>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td className="p-3 font-medium" colSpan={4}>{t('Total cost of discounts')}</td><td className="p-3 text-right font-semibold tabular-nums">{money(total, 'RON', intl)}</td><td /></tr></tfoot>
          </table>
        </Card>
      )}
    </>
  );
}
