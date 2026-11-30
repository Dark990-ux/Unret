import { compareOffers, OFFER_TAG_LABELS, OfferComparison, OfferTag } from '@unret/shared';
import { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { useTheme } from './theme';
import { Avatar, Badge, Button, Text } from './ui';
import { absUrl } from '@/lib/api';
import { date, money } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** Offers the customer can still accept. */
export const isOpenOffer = (o: any) => ['PENDING', 'MODIFICATION_REQUESTED'].includes(o.status) && !o.expired;
const startOf = (o: any) => o.latest.proposedStartAt ?? o.professional.nextAvailable?.[0] ?? null;

/** Tags (⭐ best value, 💰 lowest price, …) for the open offers of a request — same rules as the website. */
export function useOfferComparison(offers: any[] | undefined): OfferComparison {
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
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {tags.map((x) => <Badge key={x} tone={x === 'best_value' ? 'sun' : x === 'cheapest' ? 'green' : 'blue'}>{OFFER_TAG_LABELS[x].icon} {t(OFFER_TAG_LABELS[x].label)}</Badge>)}
    </View>
  );
}

const replyText = (min: number | null, t: (s: string, v?: Record<string, string | number>) => string) =>
  min === null ? '—' : min < 60 ? t('~{n} min', { n: Math.max(5, Math.round(min / 5) * 5) }) : min < 48 * 60 ? t('~{n} h', { n: Math.round(min / 60) }) : t('~{n} days', { n: Math.round(min / 1440) });

/** Side-by-side table: one column per open offer (best value first), best cell of each row highlighted. */
export function CompareTable({ offers, comparison, onAccept }: { offers: any[]; comparison: OfferComparison; onAccept: (o: any) => void }) {
  const th = useTheme();
  const { t, intl } = useT();
  const list = offers.filter(isOpenOffer).sort((a, b) => (comparison.scores[b.id] ?? 0) - (comparison.scores[a.id] ?? 0));
  const best = <T,>(vals: (T | null)[], better: (a: T, b: T) => boolean) => {
    const known = vals.filter((v): v is T => v !== null);
    if (known.length < 2) return -1;
    const top = known.reduce((a, b) => (better(b, a) ? b : a));
    return vals.filter((v) => v === top).length === 1 ? vals.indexOf(top) : -1;
  };
  const prices = list.map((o) => o.latest.priceMinor as number);
  const starts = list.map((o) => (startOf(o) ? new Date(startOf(o)).getTime() : null));
  const ratings = list.map((o) => (o.professional.ratingCount ? (o.professional.ratingAvg as number) : null));
  const jobs = list.map((o) => o.professional.completedJobs as number);
  const replies = list.map((o) => o.professional.avgResponseMinutes as number | null);
  const rows: { label: string; cells: string[]; best: number }[] = [
    { label: t('Price'), cells: list.map((o) => `${money(o.latest.priceMinor, o.latest.currency, intl)}${o.latest.priceType === 'FIXED' ? '' : ` (${t('estimate')})`}`), best: best(prices, (a, b) => a < b) },
    { label: t('Materials'), cells: list.map((o) => (o.latest.materialsIncluded ? `✓ ${t('included')}` : t('extra'))), best: -1 },
    { label: t('Deposit'), cells: list.map((o) => (o.latest.depositPercent ? `${o.latest.depositPercent}%` : t('none'))), best: -1 },
    { label: t('Can start'), cells: list.map((o) => (startOf(o) ? date(startOf(o), intl) : t('to agree'))), best: best(starts, (a, b) => a < b) },
    { label: t('Rating'), cells: list.map((o) => (o.professional.ratingCount ? `★ ${o.professional.ratingAvg.toFixed(1)} (${o.professional.ratingCount})` : t('new'))), best: best(ratings, (a, b) => a > b) },
    { label: t('Jobs done'), cells: jobs.map(String), best: best(jobs, (a, b) => a > b) },
    { label: t('Replies in'), cells: replies.map((m) => replyText(m, t)), best: best(replies, (a, b) => a < b) },
    { label: t('Verified'), cells: list.map((o) => (o.professional.badges?.identity || o.professional.badges?.business ? '✓' : '—')), best: -1 },
  ];
  const W = 150, L = 92;
  return (
    <View style={{ gap: 8 }}>
      {comparison.bestValueId && <Text variant="small">⭐ {t('Best value weighs price (40%), rating (30%), experience, start date and reply speed. Materials and deposit are shown so you can compare fairly.')}</Text>}
      <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingBottom: 6 }}>
        <View style={{ borderWidth: 1, borderColor: th.line, borderRadius: 14, overflow: 'hidden', backgroundColor: th.card }}>
          <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: th.line }}>
            <View style={{ width: L }} />
            {list.map((o) => (
              <View key={o.id} style={{ width: W, padding: 10, gap: 4, alignItems: 'center', backgroundColor: o.id === comparison.bestValueId ? th.sunSoft : 'transparent' }}>
                <Avatar name={o.professional.displayName} url={absUrl(o.professional.avatarUrl)} size={36} />
                <Text variant="label" numberOfLines={2} style={{ textAlign: 'center', fontSize: 13 }}>{o.professional.displayName}</Text>
                <OfferTags tags={comparison.tags[o.id]?.filter((x) => x === 'best_value')} />
              </View>
            ))}
          </View>
          {rows.map((r, ri) => (
            <View key={r.label} style={{ flexDirection: 'row', borderBottomWidth: ri === rows.length - 1 ? 0 : 1, borderBottomColor: th.line }}>
              <View style={{ width: L, padding: 8, justifyContent: 'center', backgroundColor: th.sunk }}><Text variant="small" style={{ fontSize: 12 }}>{r.label}</Text></View>
              {r.cells.map((c, ci) => (
                <View key={ci} style={{ width: W, padding: 8, justifyContent: 'center', alignItems: 'center', backgroundColor: ci === r.best ? 'rgba(22,163,74,0.12)' : list[ci].id === comparison.bestValueId ? th.sunSoft : 'transparent' }}>
                  <Text style={{ fontSize: 13, fontWeight: ci === r.best ? '700' : '400', color: ci === r.best ? '#15803d' : th.text, textAlign: 'center' }}>{c}</Text>
                </View>
              ))}
            </View>
          ))}
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: th.line }}>
            <View style={{ width: L }} />
            {list.map((o) => <View key={o.id} style={{ width: W, padding: 8 }}><Button small title={t('Accept')} onPress={() => onAccept(o)} variant={o.id === comparison.bestValueId ? 'primary' : 'outline'} /></View>)}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
