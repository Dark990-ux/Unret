'use client';

import { compareOffers, OFFER_TAG_LABELS, OfferComparison, OfferTag } from '@unret/shared';
import { useMemo } from 'react';
import { Avatar, Badge, Button, cx } from './ui';
import { date, money } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** Offers the customer can still accept. */
export const isOpenOffer = (o: any) => ['PENDING', 'MODIFICATION_REQUESTED'].includes(o.status) && !o.expired;
const startOf = (o: any) => o.latest.proposedStartAt ?? o.professional.nextAvailable?.[0] ?? null;

/** Tags (⭐ best value, 💰 lowest price, …) for the open offers of a request — same rules as the app. */
export function useOfferComparison(offers: any[] | undefined | null): OfferComparison {
  return useMemo(() => compareOffers((offers ?? []).filter(isOpenOffer).map((o) => ({
    id: o.id, priceMinor: o.latest.priceMinor, startsAt: startOf(o),
    ratingAvg: o.professional.ratingAvg, ratingCount: o.professional.ratingCount, completedJobs: o.professional.completedJobs,
    avgResponseMinutes: o.professional.avgResponseMinutes, materialsIncluded: o.latest.materialsIncluded,
    verified: !!(o.professional.badges?.identity || o.professional.badges?.business),
  }))), [offers]);
}

export function OfferTags({ tags }: { tags?: OfferTag[] }) {
  const { t } = useT();
  if (!tags?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="offer-tags">
      {tags.map((x) => <Badge key={x} tone={x === 'best_value' ? 'amber' : x === 'cheapest' ? 'green' : 'blue'}>{OFFER_TAG_LABELS[x].icon} {t(OFFER_TAG_LABELS[x].label)}</Badge>)}
    </div>
  );
}

const replyText = (min: number | null, t: (s: string, v?: Record<string, string | number>) => string) =>
  min === null ? '—' : min < 60 ? t('~{n} min', { n: Math.max(5, Math.round(min / 5) * 5) }) : min < 48 * 60 ? t('~{n} h', { n: Math.round(min / 60) }) : t('~{n} days', { n: Math.round(min / 1440) });

/** Side-by-side table: one column per open offer (best value first), the best value of each row in green. */
export function CompareTable({ offers, comparison, onAccept, canAccept }: { offers: any[]; comparison: OfferComparison; onAccept: (o: any) => void; canAccept: boolean }) {
  const { t, intl } = useT();
  const list = offers.filter(isOpenOffer).sort((a, b) => (comparison.scores[b.id] ?? 0) - (comparison.scores[a.id] ?? 0));
  const best = <T,>(vals: (T | null)[], better: (a: T, b: T) => boolean) => {
    const known = vals.filter((v): v is T => v !== null);
    if (known.length < 2) return -1;
    const top = known.reduce((a, b) => (better(b, a) ? b : a));
    return vals.filter((v) => v === top).length === 1 ? vals.indexOf(top) : -1;
  };
  const starts = list.map((o) => (startOf(o) ? new Date(startOf(o)).getTime() : null));
  const rows: { label: string; cells: string[]; best: number }[] = [
    { label: t('Price'), cells: list.map((o) => `${money(o.latest.priceMinor, o.latest.currency, intl)}${o.latest.priceType === 'FIXED' ? '' : ` (${t('estimate')})`}`), best: best(list.map((o) => o.latest.priceMinor as number), (a, b) => a < b) },
    { label: t('Materials'), cells: list.map((o) => (o.latest.materialsIncluded ? `✓ ${t('included')}` : t('extra'))), best: -1 },
    { label: t('Deposit'), cells: list.map((o) => (o.latest.depositPercent ? `${o.latest.depositPercent}%` : t('none'))), best: -1 },
    { label: t('Can start'), cells: list.map((o) => (startOf(o) ? date(startOf(o), intl) : t('to agree'))), best: best(starts, (a, b) => a < b) },
    { label: t('Rating'), cells: list.map((o) => (o.professional.ratingCount ? `★ ${o.professional.ratingAvg.toFixed(1)} (${o.professional.ratingCount})` : t('new'))), best: best(list.map((o) => (o.professional.ratingCount ? (o.professional.ratingAvg as number) : null)), (a, b) => a > b) },
    { label: t('Jobs done'), cells: list.map((o) => String(o.professional.completedJobs)), best: best(list.map((o) => o.professional.completedJobs as number), (a, b) => a > b) },
    { label: t('Replies in'), cells: list.map((o) => replyText(o.professional.avgResponseMinutes, t)), best: best(list.map((o) => o.professional.avgResponseMinutes as number | null), (a, b) => a < b) },
    { label: t('Verified'), cells: list.map((o) => (o.professional.badges?.identity || o.professional.badges?.business ? '✓' : '—')), best: -1 },
  ];
  return (
    <div className="space-y-2">
      {comparison.bestValueId && <p className="text-xs text-ink-muted">⭐ {t('Best value weighs price (40%), rating (30%), experience, start date and reply speed. Materials and deposit are shown so you can compare fairly.')}</p>}
      <div className="overflow-x-auto rounded-2xl border border-surface-line bg-white dark:border-white/10 dark:bg-white/5">
        <table className="w-full min-w-[520px] text-sm" data-testid="compare-table">
          <thead>
            <tr className="border-b border-surface-line dark:border-white/10">
              <th className="w-28"><span className="sr-only">{t('Offer')}</span></th>
              {list.map((o) => (
                <th key={o.id} className={cx('p-3 text-center font-medium', o.id === comparison.bestValueId && 'bg-amber-50 dark:bg-amber-500/10')}>
                  <div className="flex flex-col items-center gap-1.5">
                    <Avatar name={o.professional.displayName} url={o.professional.avatarUrl} size={36} />
                    <span className="text-ink dark:text-white">{o.professional.displayName}</span>
                    {o.id === comparison.bestValueId && <OfferTags tags={['best_value']} />}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b border-surface-line last:border-0 dark:border-white/10">
                <th className="bg-surface-sunk px-3 py-2 text-left text-xs font-medium text-ink-muted dark:bg-white/5">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={i} className={cx('px-3 py-2 text-center', i === r.best ? 'bg-green-50 font-semibold text-green-700 dark:bg-green-500/10 dark:text-green-300' : list[i].id === comparison.bestValueId && 'bg-amber-50/60 dark:bg-amber-500/5')}>{c}</td>
                ))}
              </tr>
            ))}
            {canAccept && (
              <tr>
                <td />
                {list.map((o) => <td key={o.id} className="p-2 text-center"><Button size="sm" variant={o.id === comparison.bestValueId ? 'primary' : 'outline'} onClick={() => onAccept(o)}>{t('Accept')}</Button></td>)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
