'use client';

import { useState } from 'react';
import { Card, PageHeader, PageLoader, Select, Stat } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><Analytics /></AdminShell>;
}

function Analytics() {
  const { t, intl } = useT();
  const [days, setDays] = useState('30');
  const { data: a, loading } = useApi<any>('/admin/analytics', { days });
  const pct = (v: number | null) => (v == null ? '—' : `${v}%`);
  return (
    <>
      <PageHeader title={t('Platform analytics')} actions={<Select value={days} onChange={(e) => setDays(e.target.value)} aria-label={t('Period')}><option value="7">{t('Last 7 days')}</option><option value="30">{t('Last 30 days')}</option><option value="90">{t('Last 90 days')}</option><option value="365">{t('Last year')}</option></Select>} />
      {loading || !a ? <PageLoader /> : (
        <div className="space-y-6">
          <BetaScorecard days={days} />
          <Card className="bg-brand-800 p-6 text-white dark:bg-brand-900">
            <div className="text-sm text-brand-100">{t('Key metric')}: {t(a.headline.label)}</div>
            <div className="mt-1 text-5xl font-semibold tabular-nums">{pct(a.headline.requestToCompletedJobRate)}</div>
            <div className="mt-1 text-sm text-brand-100">{t('{c} completed jobs from {p} published requests', { c: a.funnel.completedJobs, p: a.funnel.publishedRequests })}</div>
          </Card>
          <section>
            <h2 className="mb-3 font-semibold text-ink dark:text-white">{t('Marketplace funnel')}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t('Published requests')} value={a.funnel.publishedRequests} />
              <Stat label={t('With ≥1 offer')} value={pct(a.funnel.requestsWithOneOfferRate)} hint={a.funnel.requestsWithOneOffer} />
              <Stat label={t('With ≥2 offers')} value={pct(a.funnel.requestsWithTwoOffersRate)} hint={a.funnel.requestsWithTwoOffers} />
              <Stat label={t('Avg. time to first offer')} value={a.funnel.avgMinutesToFirstOffer == null ? '—' : `${a.funnel.avgMinutesToFirstOffer} min`} />
              <Stat label={t('Offer acceptance rate')} value={pct(a.funnel.offerAcceptanceRate)} />
              <Stat label={t('Completed jobs')} value={a.funnel.completedJobs} />
              <Stat label={t('Cancellation rate')} value={pct(a.quality.cancellationRate)} />
              <Stat label={t('Dispute rate')} value={pct(a.quality.disputeRate)} />
            </div>
          </section>
          <section>
            <h2 className="mb-3 font-semibold text-ink dark:text-white">{t('Supply and demand')}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t('Registered professionals')} value={a.supply.registeredProfessionals} />
              <Stat label={t('Active professionals (30d)')} value={a.supply.activeProfessionals30d} />
              <Stat label={t('Professional retention')} value={pct(a.supply.professionalRetention)} hint={t('Active in last 30d, joined >60d ago')} />
              <Stat label={t('Active customers (30d)')} value={a.demand.activeCustomers30d} />
              <Stat label={t('Repeat customers')} value={a.demand.repeatCustomers} />
              <Stat label={t('Active users')} value={a.demand.totalActiveUsers} />
              {a.revenue.map((r: any) => <Stat key={r.currency} label={t('Online volume ({cur})', { cur: r.currency })} value={money(r._sum.grossMinor, r.currency, intl)} hint={`${t('Fees')}: ${money(r._sum.platformFeeMinor, r.currency, intl)}`} />)}
            </div>
          </section>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold text-ink dark:text-white">{t('Top categories by requests')}</h2>
            {!a.topCategories.length ? <p className="text-sm text-ink-muted">{t('No data yet.')}</p> : (
              <ul className="space-y-2">
                {a.topCategories.map((c: any) => {
                  const max = a.topCategories[0].requests;
                  return (
                    <li key={c.categoryId} className="grid grid-cols-[160px_1fr_40px] items-center gap-3 text-sm">
                      <span className="truncate">{c.name}</span>
                      <div className="h-2.5 overflow-hidden rounded-full bg-surface-sunk dark:bg-white/10"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(c.requests / max) * 100}%` }} /></div>
                      <span className="text-right tabular-nums">{c.requests}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

const METRIC_TEXT: Record<string, { label: string; target: string }> = {
  offer24h: { label: 'Requests with an offer within 24 hours', target: 'Target: 80% or more' },
  firstOffer: { label: 'Typical time to the first offer', target: 'Target: under 4 hours' },
  hired: { label: 'Requests that led to a hired professional', target: 'Target: 40% or more' },
  rating: { label: 'Average rating', target: 'Target: 4.5 or more' },
  repeat: { label: 'Customers who hired again within 60 days', target: 'Target: 20% or more' },
  prosWeekly: { label: 'Professionals active this week', target: 'Target: 60% or more' },
};

/** The beta's success numbers against their targets: green when on target, amber when not, grey until there is data. */
function BetaScorecard({ days }: { days: string }) {
  const { t, intl } = useT();
  const { data: b } = useApi<any>('/admin/beta-scorecard', { days });
  if (!b) return null;
  const show = (m: any) => {
    if (m.value == null) return '—';
    if (m.unit === 'min') return m.value < 120 ? `${m.value} min` : `${(m.value / 60).toLocaleString(intl, { maximumFractionDigits: 1 })} h`;
    if (m.unit === '★') return `${m.value.toLocaleString(intl)} ★`;
    return `${m.value.toLocaleString(intl)}%`;
  };
  const totalFeedback = b.feedback.good + b.feedback.ok + b.feedback.bad;
  return (
    <section aria-labelledby="beta-h">
      <h2 id="beta-h" className="font-semibold text-ink dark:text-white">{t('Beta scorecard')}</h2>
      <p className="mb-3 text-sm text-ink-muted dark:text-white/70">{t('If the first two are below target, find more professionals before more customers.')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {b.metrics.map((m: any) => {
          const ok = m.value == null ? null : m.better === 'higher' ? m.value >= m.target : m.value <= m.target;
          return (
            <Card key={m.id} className={`border-l-4 p-4 ${ok == null ? 'border-l-surface-line dark:border-l-white/20' : ok ? 'border-l-emerald-500' : 'border-l-amber-500'}`}>
              <div className="text-sm text-ink-muted dark:text-white/70">{t(METRIC_TEXT[m.id].label)}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-ink dark:text-white">{show(m)}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                <span className={ok == null ? 'text-ink-muted dark:text-white/60' : ok ? 'font-semibold text-emerald-800 dark:text-emerald-300' : 'font-semibold text-amber-900 dark:text-amber-300'}>{ok == null ? t('No data yet') : ok ? `✓ ${t('On target')}` : `! ${t('Below target')}`}</span>
                <span className="text-ink-muted dark:text-white/60">{t(METRIC_TEXT[m.id].target)}</span>
              </div>
            </Card>
          );
        })}
        <Card className="p-4">
          <div className="text-sm text-ink-muted dark:text-white/70">{t('Feedback from the button')}</div>
          <div className="mt-1 flex gap-4 text-2xl font-semibold tabular-nums text-ink dark:text-white" aria-label={t('{g} happy, {o} neutral, {b} unhappy', { g: b.feedback.good, o: b.feedback.ok, b: b.feedback.bad })}>
            <span>😊 {b.feedback.good}</span><span>😐 {b.feedback.ok}</span><span>😟 {b.feedback.bad}</span>
          </div>
          <div className="mt-1 text-xs text-ink-muted dark:text-white/60">{totalFeedback ? t('Read them in Support (type: Feedback).') : t('No feedback yet.')}</div>
        </Card>
      </div>
    </section>
  );
}
