'use client';

import { useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, PageLoader } from '@/components/ui-exports';
import { ProShell } from '@/components/shell';
import { date } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Mine = { code: string; link: string; joined: number; rewarded: number; freeMonthCredits: number; rules: { days: number; yearlyLimit: number; freeDays: number }; invited: { firstName: string; status: 'PENDING' | 'REWARDED' | 'EXPIRED'; note: string | null; createdAt: string; rewardedAt: string | null }[] };

export default function Page() {
  return <ProShell><Invite /></ProShell>;
}

function Invite() {
  const { t, intl } = useT();
  const { data: m, loading } = useApi<Mine>('/referrals/mine');
  const [copied, setCopied] = useState<string | null>(null);
  if (loading || !m) return <PageLoader />;
  const message = t('I use UNRET to get customers. Join with my link and we both get a free month of Standard: {link}', { link: m.link });
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 2000); } catch { /* ignore */ } };
  const share = async () => { if (navigator.share) await navigator.share({ title: 'UNRET', text: message, url: m.link }).catch(() => undefined); else copy('message', message); };
  const tone = { PENDING: 'amber', REWARDED: 'green', EXPIRED: 'gray' } as const;
  const label = { PENDING: t('Waiting for their first job'), REWARDED: t('Free month given ✓'), EXPIRED: t('No reward') };
  return (
    <>
      <PageHeader title={t('Invite a colleague')} subtitle={t('Know a good electrician, plumber, cleaner…? Invite them: when they complete their first job on UNRET, you both get a free month of Standard.')} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card className="space-y-4 p-5" data-testid="invite-card">
            <div className="text-sm text-ink-muted">{t('Your invitation link')}</div>
            <div className="flex gap-2"><Input readOnly aria-label={t('Your invite link')} value={m.link} onFocus={(e) => e.target.select()} /><Button variant="outline" onClick={() => copy('link', m.link)}>{copied === 'link' ? t('Copied ✓') : t('Copy')}</Button></div>
            <div className="text-sm text-ink-muted">{t('Or tell them your code')}: <b className="text-lg tracking-wider text-ink dark:text-white">{m.code}</b></div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={share}>📤 {t('Share')}</Button>
              <Button variant="outline" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener')}>WhatsApp</Button>
              <Button variant="outline" onClick={() => copy('message', message)}>{copied === 'message' ? t('Copied ✓') : t('Copy message')}</Button>
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold text-ink dark:text-white">{t('Your invitations')}</h2>
            {!m.invited.length ? <p className="text-sm text-ink-muted">{t('Nobody has joined with your link yet.')}</p> : (
              <ul className="divide-y divide-surface-line dark:divide-white/10">
                {m.invited.map((x, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <span><b>{x.firstName}</b> <span className="text-ink-muted">· {t('joined {date}', { date: date(x.createdAt, intl) })}</span></span>
                    <Badge tone={tone[x.status]}>{label[x.status]}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card className="h-fit space-y-3 p-5 text-sm">
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-surface-sunk p-3 dark:bg-white/5"><div className="text-2xl font-semibold">{m.joined}</div><div className="text-xs text-ink-muted">{t('joined')}</div></div>
            <div className="rounded-xl bg-surface-sunk p-3 dark:bg-white/5"><div className="text-2xl font-semibold">{m.rewarded}</div><div className="text-xs text-ink-muted">{t('free months earned')}</div></div>
          </div>
          {m.freeMonthCredits > 0 && <p className="rounded-lg bg-amber-50 p-2 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">🎁 {t('{n} free month(s) waiting: they start when your card plan ends.', { n: m.freeMonthCredits })}</p>}
          <h3 className="font-semibold text-ink dark:text-white">{t('How it works')}</h3>
          <ol className="list-decimal space-y-1 pl-5 text-ink-soft dark:text-white/75">
            <li>{t('Your colleague creates a professional account with your link or code.')}</li>
            <li>{t('They complete their first job for a customer within {n} days.', { n: m.rules.days })}</li>
            <li>{t('You both get {n} days of Standard, free. Nothing is ever charged for it.', { n: m.rules.freeDays })}</li>
          </ol>
          <p className="text-xs text-ink-muted">{t('Up to {n} free months a year. Jobs you hire them for yourself do not count.', { n: m.rules.yearlyLimit })}</p>
        </Card>
      </div>
    </>
  );
}
