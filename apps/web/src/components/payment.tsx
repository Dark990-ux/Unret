'use client';

import { Fragment, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, majorToMinor, money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { Alert, Badge, Button, Field, Input, Tone, cx } from './ui';
import { useAppConfig } from './beta';

export type Method = 'TRANSFER' | 'CASH' | 'PLATFORM';
export const METHODS: { value: Method; icon: string; title: string; text: string }[] = [
  { value: 'TRANSFER', icon: '💳', title: 'Card / bank transfer', text: 'You pay the professional directly. They confirm in the app when the money arrives.' },
  { value: 'CASH', icon: '💵', title: 'Cash', text: 'You pay face to face. The professional confirms in the app when they receive it.' },
  { value: 'PLATFORM', icon: '✦', title: 'Through UNRET', text: 'Pay by card in the app. UNRET keeps the money safe and sends it to the professional when the job is done.' },
];
export const methodLabel = (m: string | null | undefined) => (m === 'CASH' ? 'Cash' : m === 'PLATFORM' ? 'Through UNRET' : m === 'TRANSFER' ? 'Card / bank transfer' : m === 'DIRECT' ? 'Direct payment' : '—');
export const methodIcon = (m: string | null | undefined) => (m === 'CASH' ? '💵' : m === 'PLATFORM' ? '✦' : '💳');

export function PaymentMethodPicker({ value, onChange, name = 'payment-method' }: { value: Method | null; onChange: (m: Method) => void; name?: string }) {
  const { t } = useT();
  // Without online payments (free launch) the customer pays the professional directly: cash or transfer.
  const online = useAppConfig()?.onlinePayments ?? true;
  const methods = METHODS.filter((m) => online || m.value !== 'PLATFORM');
  return (
    <div role="radiogroup" aria-label={t('How will you pay?')} className={cx('grid gap-2', methods.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {methods.map((m) => {
        const on = value === m.value;
        return (
          <label key={m.value} className={cx('flex cursor-pointer gap-3 rounded-xl border p-3 text-sm transition-colors', on ? 'border-2 border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-surface-line hover:border-brand-400 dark:border-white/15')}>
            <input type="radio" name={name} value={m.value} checked={on} onChange={() => onChange(m.value)} className="mt-1 h-4 w-4 accent-brand-700" />
            <span className="min-w-0">
              <span className="block font-semibold text-ink dark:text-white">{m.icon} {t(m.title)}</span>
              <span className="mt-0.5 block text-xs text-ink-muted dark:text-white/60">{t(m.text)}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

const STATE: Record<string, [string, Tone]> = {
  unpaid: ['Not paid yet', 'amber'], awaiting_confirmation: ['Waiting for confirmation', 'blue'], deposit_paid: ['Deposit paid', 'blue'], paid: ['Paid', 'green'],
  partly_paid: ['Partly paid', 'blue'], processing: ['Payment in progress', 'blue'], held: ['Paid, held by UNRET', 'violet'], paid_out: ['Sent to the professional', 'green'], refunded: ['Refunded', 'gray'],
};
export function PaymentStateBadge({ state }: { state: string }) {
  const { t } = useT();
  const [l, tone] = STATE[state] ?? [state, 'gray' as Tone];
  return <Badge tone={tone}>{t(l)}</Badge>;
}

export const DEPOSIT_OPTIONS = [10, 20, 30, 40, 50];
export const formatIban = (iban: string) => iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();

/** Offer form: ask for a deposit (10–50% of the price) before starting the work. */
export function DepositPicker({ value, note, price, currency, onChange }: { value: string; note: string; price: string; currency: string; onChange: (percent: string, note: string) => void }) {
  const { t, intl } = useT();
  const amount = value && Number(price) > 0 ? money(Math.round(((majorToMinor(price) ?? 0) * Number(value)) / 100), currency, intl) : null;
  return (
    <div className="space-y-2 rounded-xl border border-surface-line p-3 dark:border-white/15">
      <div className="text-sm font-medium text-ink dark:text-white">{t('Deposit before starting')}</div>
      <div role="radiogroup" aria-label={t('Deposit before starting')} className="flex flex-wrap gap-1.5">
        {['', ...DEPOSIT_OPTIONS.map(String)].map((v) => (
          <button key={v || 'none'} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v, note)}
            className={cx('rounded-full border px-3 py-1 text-sm', value === v ? 'border-brand-600 bg-brand-600 text-white' : 'border-surface-line hover:border-brand-400 dark:border-white/15')}>
            {v ? `${v}%` : t('No deposit')}
          </button>
        ))}
      </div>
      {value ? (
        <>
          <p className="text-xs text-ink-muted">{amount ? t('The customer pays {amount} before you start; the rest when the job is done.', { amount }) : t('The customer pays this part before you start; the rest when the job is done.')}</p>
          <Input value={note} onChange={(e) => onChange(value, e.target.value)} maxLength={300} placeholder={t('What the deposit covers, e.g. materials')} aria-label={t('What the deposit covers')} />
        </>
      ) : <p className="text-xs text-ink-muted">{t('The customer pays everything at the end, or as agreed.')}</p>}
    </div>
  );
}

/** Small line shown on offer cards when a deposit is requested. */
export function DepositLine({ priceMinor, percent, note, currency }: { priceMinor: number; percent?: number | null; note?: string | null; currency: string }) {
  const { t, intl } = useT();
  if (!percent) return null;
  return <div className="text-sm text-ink-soft dark:text-white/70">💰 {t('Deposit: {amount} ({pct}%) before starting', { amount: money(Math.round((priceMinor * percent) / 100), currency, intl), pct: percent })}{note ? ` · ${note}` : ''}</div>;
}

function CopyIban({ iban }: { iban: string }) {
  const { t } = useT();
  const [done, setDone] = useState(false);
  return <Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(iban); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* ignore */ } }}>{done ? t('Copied') : t('Copy IBAN')}</Button>;
}

/** Payment card on the job page: amounts, what happens next for this method, and the right button for this person. */
export function PaymentPanel({ job, onUpdated }: { job: any; onUpdated: (j: any) => void }) {
  const { t, intl } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [checkout, setCheckout] = useState<any | null>(null);
  const can = (a: string) => job.allowedActions.includes(a);
  const isCustomer = job.viewerRole === 'customer';
  const cur = job.currency;
  const m = (v: number) => money(v, cur, intl);
  const s = job.payment ?? { totalMinor: job.agreedPriceMinor, depositMinor: job.depositMinor ?? 0, paidMinor: 0, remainingMinor: job.agreedPriceMinor, depositPaid: false };
  const deposit = s.depositMinor > 0;
  const depositDue = deposit && s.paidMinor === 0;
  const awaitingPay = job.payments.find((p: any) => p.status === 'AWAITING_CONFIRMATION');
  const suggested = awaitingPay?.grossMinor ?? (depositDue ? s.depositMinor : s.remainingMinor);
  const [amount, setAmount] = useState(String(suggested / 100));
  const pro = job.professional.displayName;
  const state: string = job.paymentState ?? 'unpaid';
  const live = job.payments.filter((p: any) => p.status !== 'FAILED');
  const platformPaid = live.filter((p: any) => p.method === 'PLATFORM' && ['SUCCEEDED', 'PARTIALLY_REFUNDED'].includes(p.status));
  const heldPayout = platformPaid.filter((p: any) => p.payoutStatus === 'HELD').reduce((a: number, p: any) => a + p.payoutMinor, 0);
  const lastPayout = platformPaid.map((p: any) => p.payoutAt).filter(Boolean).sort().pop();
  const run = async (fn: () => Promise<any>) => { setBusy(true); setErr(null); try { const r = await fn(); if (r?.id && r.allowedActions) onUpdated(r); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const reload = async () => onUpdated(await api(`/jobs/${job.id}`));
  const pay = (part?: string) => run(async () => {
    const r = await api<any>(`/payments/jobs/${job.id}/checkout`, { body: { ...(part ? { part } : {}), returnUrl: `${window.location.origin}/jobs/${job.id}` } });
    if (r.checkoutUrl) window.location.assign(r.checkoutUrl); // the provider's secure payment page
    else setCheckout(r); // development provider: simulate below
  });
  // Back from the payment page: ask the provider for the result right away (the webhook may still be on its way).
  const [returned, setReturned] = useState<string | null>(null);
  const pendingId = live.find((p: any) => p.method === 'PLATFORM' && p.status === 'PENDING' && p.provider !== 'mock')?.id;
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('payment');
    if (q) { setReturned(q); window.history.replaceState(null, '', window.location.pathname); }
    if (!pendingId) return;
    if (q === 'cancelled') { api(`/payments/${pendingId}/cancel`, { method: 'POST' }).then(() => reload()).catch(() => undefined); return; }
    let stop = false;
    const tick = async (n: number) => {
      try { const p = await api<any>(`/payments/${pendingId}/sync`, { method: 'POST' }); if (p.status !== 'PENDING') { if (!stop) await reload(); return; } } catch { /* try again */ }
      if (!stop && n < 5) setTimeout(() => tick(n + 1), 2000);
    };
    tick(0);
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingId]);

  // Coupon (paid by UNRET out of its fee): only for payments through UNRET. It covers every payment of the job.
  const coupon = isCustomer ? job.coupon as { code: string; title: string; discountMinor: number; depositDiscountMinor?: number; usedMinor?: number; used: boolean; auto: boolean } | null : null;
  const platform = job.paymentMethod === 'PLATFORM';
  const discount = coupon && platform ? coupon.discountMinor : 0;
  const depositDiscount = coupon && platform ? coupon.depositDiscountMinor ?? 0 : 0;
  const usedDiscount = coupon?.usedMinor ?? 0;
  const started = ['IN_PROGRESS', 'COMPLETED'].includes(job.status);
  // The deposit is released when the work starts; say "sent" only once it really was.
  const depositSent = job.payments.some((p: any) => p.kind === 'DEPOSIT' && p.payoutStatus === 'SENT');

  let text: string;
  if (job.paymentMethod === 'PLATFORM') {
    if (state === 'held') text = isCustomer ? t('Paid. UNRET holds the money and sends it to {name} when the job is done.', { name: pro }) : t('The customer paid. You receive {amount} when the job is completed.', { amount: m(heldPayout) });
    else if (state === 'paid_out') text = t('Sent to the professional on {date}.', { date: dateTime(lastPayout, intl) });
    else if (state === 'refunded') text = t('The payment was refunded to the customer.');
    else if (state === 'deposit_paid') text = isCustomer
      ? (depositSent ? t('Deposit paid and sent to {name}. {amount} is left to pay.', { name: pro, amount: m(s.remainingMinor - discount) }) : started ? t('Deposit paid and on its way to {name}. {amount} is left to pay.', { name: pro, amount: m(s.remainingMinor - discount) }) : t('Deposit paid. UNRET releases it to {name} when the work starts. {amount} is left to pay.', { name: pro, amount: m(s.remainingMinor - discount) }))
      : (depositSent ? t('The deposit was sent to you. The customer pays the rest through UNRET.') : started ? t('The deposit is on its way to you. If you have not added a payout account yet, add it to receive the money.') : t('The customer paid the deposit. You receive it when you start the work; the rest is paid later.'));
    else if (depositDue) text = isCustomer ? t('{name} asks for a {amount} deposit before starting. Pay the deposit now and the rest later, or everything at once.', { name: pro, amount: m(s.depositMinor) }) : t('The customer pays a {amount} deposit through UNRET. You receive it when you start the work.', { amount: m(s.depositMinor) });
    else text = isCustomer ? t('Pay {amount} by card in the app. UNRET keeps it safe until the job is done.', { amount: m(s.remainingMinor - discount) }) : t('The customer will pay {amount} through UNRET. You are paid when the job is completed.', { amount: m(s.remainingMinor) });
  } else if (state === 'paid') text = t('{name} confirmed receiving the payment.', { name: pro });
  else if (state === 'awaiting_confirmation') text = isCustomer ? t('You said you paid. Waiting for {name} to confirm receiving it.', { name: pro }) : t('The customer says they paid {amount}. Confirm once you receive it.', { amount: m(awaitingPay?.grossMinor ?? s.remainingMinor) });
  else if (state === 'deposit_paid') text = s.depositPaid ? t('Deposit paid. {amount} is left to pay.', { amount: m(s.remainingMinor) }) : t('{amount} is left to pay.', { amount: m(s.remainingMinor) });
  else if (depositDue) text = isCustomer ? t('{name} asks for a {amount} deposit before starting. The rest is paid when the job is done.', { name: pro, amount: m(s.depositMinor) }) : t('You asked for a {amount} deposit. Confirm here when you receive it.', { amount: m(s.depositMinor) });
  else if (job.paymentMethod === 'CASH') text = isCustomer ? t('Pay {amount} in cash to {name}. They confirm in the app when they receive it.', { amount: m(s.remainingMinor), name: pro }) : t('Collect {amount} in cash, then confirm here.', { amount: m(s.remainingMinor) });
  else text = isCustomer ? t('Pay {amount} to {name} by card or bank transfer, then tap “I have paid”.', { amount: m(s.remainingMinor), name: pro }) : t('When the transfer arrives, confirm it here.');

  const rows: [string, string, boolean?][] = [[t('Total'), m(s.totalMinor)]];
  if (deposit) rows.push([t('Deposit'), m(s.depositMinor) + (s.depositPaid ? ' ✓' : '')]);
  // The customer sees what they actually paid; the discount UNRET covered is its own line.
  if (s.paidMinor > 0) rows.push([t('Paid'), m(s.paidMinor - usedDiscount)]);
  if (usedDiscount > 0) rows.push([`🎁 ${t('Discount')} (${coupon!.code})`, `−${m(usedDiscount)} ✓`]);
  if (s.paidMinor > 0 && s.remainingMinor > 0) rows.push([t('Left to pay'), m(s.remainingMinor), true]);
  if (discount) rows.push([`🎁 ${coupon!.title}`, `−${m(discount)}`]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium text-ink dark:text-white">{methodIcon(job.paymentMethod)} {t(methodLabel(job.paymentMethod))}</div>
        <PaymentStateBadge state={state === 'deposit_paid' && !s.depositPaid ? 'partly_paid' : state} />
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xl bg-surface-muted p-3 text-sm dark:bg-white/5">
        {rows.map(([k, v, strong]) => (<Fragment key={k}><dt className="text-ink-muted">{k}</dt><dd className={cx('text-right tabular-nums', strong ? 'font-bold text-ink dark:text-white' : 'text-ink dark:text-white')}>{v}</dd></Fragment>))}
      </dl>
      {deposit && job.depositNote && <p className="text-xs text-ink-muted">💰 {t('Deposit for')}: {job.depositNote}</p>}
      {isCustomer && job.onlinePayments !== false && s.remainingMinor > 0 && !usedDiscount && (platform ? can('pay_online') : can('change_payment_method')) && (
        <CouponField jobId={job.id} coupon={coupon} platform={platform} onUpdated={onUpdated} />
      )}
      <p className="text-sm text-ink-soft dark:text-white/70">{text}</p>
      {returned === 'cancelled' && <Alert tone="amber">{t('Payment cancelled. You were not charged.')}</Alert>}
      {returned === 'success' && pendingId && <Alert tone="blue">{t('Thank you! Confirming your payment…')}</Alert>}
      {isCustomer && can('pay_online') && job.paymentProvider === 'stripe' && <p className="text-xs text-ink-muted">🔒 {t('You pay on Stripe’s secure page. UNRET never sees your card details.')}</p>}
      {job.payTo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-brand-300 p-3 dark:border-brand-700">
          <div className="min-w-0 text-sm">
            <div className="text-xs text-ink-muted">{t('Pay to')} · {job.payTo.holderName}</div>
            <div className="font-mono font-semibold tracking-wide text-ink dark:text-white" data-testid="pay-to-iban">{formatIban(job.payTo.iban)}</div>
          </div>
          <CopyIban iban={job.payTo.iban} />
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        {can('mark_paid') && (depositDue ? (
          <>
            <Button loading={busy} onClick={() => run(() => api(`/payments/jobs/${job.id}/mark-paid`, { body: { part: 'deposit' } }))}>{t('I have paid the deposit ({amount})', { amount: m(s.depositMinor) })}</Button>
            <Button variant="outline" loading={busy} onClick={() => run(() => api(`/payments/jobs/${job.id}/mark-paid`, { body: { part: 'full' } }))}>{t('I have paid everything')}</Button>
          </>
        ) : <Button loading={busy} onClick={() => run(() => api(`/payments/jobs/${job.id}/mark-paid`, { body: { part: 'full' } }))}>{s.paidMinor > 0 ? t('I have paid the rest ({amount})', { amount: m(s.remainingMinor) }) : t('I have paid')}</Button>)}
        {can('confirm_payment') && (
          <>
            <div className="w-40"><Field label={t('Amount received ({cur})', { cur })}><Input id="received-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field></div>
            <Button loading={busy} onClick={() => run(() => api(`/payments/jobs/${job.id}/confirm`, { body: { amountMinor: majorToMinor(amount) } }))}>{job.paymentMethod === 'CASH' ? t('Confirm cash received') : t('Confirm payment received')}</Button>
            {depositDue && !awaitingPay && <span className="w-full text-xs text-ink-muted">{t('Enter the deposit ({amount}) or the full price, whatever you received.', { amount: m(s.depositMinor) })}</span>}
          </>
        )}
        {!checkout && can('pay_deposit') && <Button loading={busy} className="!bg-accent-500 !text-accent-ink hover:!bg-accent-400" onClick={() => pay('deposit')}>{t('Pay deposit {amount}', { amount: m(s.depositMinor - depositDiscount) })}</Button>}
        {!checkout && can('pay_online') && <Button loading={busy} variant={can('pay_deposit') ? 'outline' : undefined} className={can('pay_deposit') ? '' : '!bg-accent-500 !text-accent-ink hover:!bg-accent-400'} onClick={() => pay()}>{s.paidMinor > 0 ? t('Pay the rest {amount}', { amount: m(s.remainingMinor - discount) }) : t('Pay {amount} now', { amount: m(s.remainingMinor - discount) })}</Button>}
        {can('change_payment_method') && !changing && <Button variant="ghost" onClick={() => setChanging(true)}>{t('Change payment method')}</Button>}
      </div>
      {checkout && (
        <div className="space-y-2">
          <Alert tone="amber">{t('Development mode: no real payment provider is configured. Simulate the result below.')} ({m(checkout.amountMinor)})</Alert>
          <div className="flex gap-2">
            <Button loading={busy} onClick={() => run(async () => { await api(`/payments/${checkout.paymentId}/mock-confirm`, { body: { outcome: 'succeed' } }); setCheckout(null); await reload(); })}>{t('Simulate successful payment')}</Button>
            <Button variant="outline" onClick={() => run(async () => { await api(`/payments/${checkout.paymentId}/mock-confirm`, { body: { outcome: 'fail' } }); setCheckout(null); await reload(); })}>{t('Simulate failure')}</Button>
          </div>
        </div>
      )}
      {changing && (
        <div className="space-y-2">
          <PaymentMethodPicker name="change-method" value={job.paymentMethod} onChange={(mm) => { setChanging(false); if (mm !== job.paymentMethod) run(() => api(`/payments/jobs/${job.id}/method`, { method: 'PATCH', body: { method: mm } })); }} />
          <Button size="sm" variant="ghost" onClick={() => setChanging(false)}>‹ {t('Back')}</Button>
        </div>
      )}
      {live.length > 0 && (
        <ul className="divide-y divide-surface-line text-sm dark:divide-white/10">
          {live.map((p: any) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-ink-muted">{p.kind === 'DEPOSIT' ? t('Deposit') : p.kind === 'BALANCE' ? t('Rest of the price') : t('Payment')} · {dateTime(p.confirmedAt ?? p.createdAt, intl)}{p.payoutAt ? ` · ${t('paid out {date}', { date: dateTime(p.payoutAt, intl) })}` : ''}{p.status === 'AWAITING_CONFIRMATION' ? ` · ${t('Waiting for confirmation')}` : ''}</span>
              <b className="tabular-nums">{m(p.grossMinor)}</b>
            </li>
          ))}
        </ul>
      )}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}

/** Shown on a job whose time is over while the payment is not confirmed: what is missing and what happens next. */
export function PaymentFollowUp({ job }: { job: any }) {
  const { t, intl } = useT();
  const c = job.paymentCheck;
  if (!c) return null;
  const amount = money(job.payment?.remainingMinor ?? job.agreedPriceMinor, job.currency, intl);
  const other = job.viewerRole === 'customer' ? t('the professional') : t('the customer');
  const ask = c.mine === 'pay' ? t('Please pay {amount} with the button below.', { amount })
    : c.mine === 'mark_paid' ? t('If you already paid {amount}, tap "I paid" below. If not, please pay the professional now.', { amount })
    : c.mine === 'confirm' ? (c.waitingFor.customer ? t('No payment is confirmed yet. When you receive {amount}, confirm it below.', { amount }) : t('The customer says they paid. Confirm below once the money arrived.'))
    : t('We are waiting for {who} and sent them a reminder.', { who: other });
  const steps: [string, string | null, boolean][] = [
    [t('Job ended'), c.endsAt, true],
    [t('Reminder 1'), c.reminder1At ?? null, !!c.reminder1At],
    [t('Reminder 2'), c.reminder2At ?? c.nextReminderAt ?? null, !!c.reminder2At],
    [t('The UNRET team checks'), c.escalatedAt ?? c.teamCheckAt ?? null, !!c.escalatedAt],
  ];
  return (
    <div data-testid="payment-follow-up" className="mb-4 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="font-semibold text-ink dark:text-white">⏰ {c.stage >= 3 ? t('The UNRET team is checking this payment') : t('The job is over and the payment is not confirmed')}</div>
      <p className="text-ink-soft dark:text-white/80">{ask}</p>
      {c.stage >= 3 && <p className="text-xs text-ink-muted">{t('Nobody confirmed the payment after two reminders, so the UNRET team was asked to check. They may contact you. You can still confirm it here at any time.')}</p>}
      <ol className="space-y-1">
        {steps.map(([label, at, done]) => (
          <li key={label} className="flex items-center gap-2 text-xs">
            <span className={done ? 'text-brand-700 dark:text-brand-300' : 'text-ink-muted'}>{done ? '●' : '○'}</span>
            <span className="flex-1 text-ink-soft dark:text-white/80">{label}</span>
            <span className={done ? 'text-ink dark:text-white' : 'text-ink-muted'}>{at ? `${done ? '' : `${t('by')} `}${dateTime(at, intl)}` : '—'}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** "Have a code?" on the job's payment (and a nudge to pay through UNRET, where discounts apply). */
function CouponField({ jobId, coupon, platform, onUpdated }: { jobId: string; coupon: { code: string; title: string; discountMinor: number; auto: boolean } | null; platform: boolean; onUpdated: (j: any) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<any>) => { setBusy(true); setErr(null); try { onUpdated(await fn()); setOpen(false); setCode(''); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); } };
  if (!platform) return coupon ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-testid="coupon-nudge">🎁 {t('Pay through UNRET and get {title}.', { title: coupon.title })}</p> : null;
  return (
    <div className="space-y-2 text-sm" data-testid="coupon">
      {coupon && !coupon.auto && <p className="text-ink-muted">{t('Code {code} applied.', { code: coupon.code })} <button type="button" className="underline" onClick={() => run(() => api(`/payments/jobs/${jobId}/coupon`, { method: 'DELETE' }))}>{t('Remove')}</button></p>}
      {!open ? <button type="button" className="text-brand-700 underline dark:text-brand-300" onClick={() => setOpen(true)}>{t('Have a discount code?')}</button> : (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => api(`/payments/jobs/${jobId}/coupon`, { body: { code } })); }}>
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('Code')} maxLength={30} className="w-40" autoFocus />
          <Button type="submit" size="sm" variant="outline" loading={busy} disabled={code.trim().length < 3}>{t('Apply')}</Button>
        </form>
      )}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}
