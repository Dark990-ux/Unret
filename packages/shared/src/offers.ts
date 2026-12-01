/**
 * Comparing the offers a customer received for one request (app and website use the same rules).
 *
 * Tags shown on offers:
 *  - best_value  ⭐ the best balance of price, rating, experience, start date and reply speed (only with 2+ offers)
 *  - cheapest    💰 lowest price
 *  - top_rated   ★ highest rating (weighted, so 1 review of 5★ doesn't beat 50 reviews of 4.8★)
 *  - soonest     📅 can start first
 *  - fast_reply  ⚡ usually replies within an hour
 */
export type OfferTag = 'best_value' | 'cheapest' | 'top_rated' | 'soonest' | 'fast_reply';

export type ComparableOffer = {
  id: string;
  priceMinor: number;
  /** Proposed start, or the professional's next free time */
  startsAt: string | Date | null;
  ratingAvg: number;
  ratingCount: number;
  completedJobs: number;
  avgResponseMinutes: number | null;
  materialsIncluded: boolean;
  verified: boolean;
};

export type OfferComparison = {
  tags: Record<string, OfferTag[]>;
  bestValueId: string | null;
  /** 0…1 best-value score per offer (higher is better) */
  scores: Record<string, number>;
};

/** Same weighting as search ranking: few reviews are pulled towards an average 4.0. */
export const weightedRating = (avg: number, count: number, prior = 4.0, weight = 3) => (prior * weight + avg * count) / (weight + count);

/** Weights of the best-value score (sum = 1). Price matters most, then how good the professional is. */
export const BEST_VALUE_WEIGHTS = { price: 0.4, rating: 0.3, experience: 0.1, start: 0.1, reply: 0.1 } as const;

const time = (d: string | Date | null) => (d ? new Date(d).getTime() : null);

export function compareOffers(offers: ComparableOffer[], now = Date.now()): OfferComparison {
  const tags: Record<string, OfferTag[]> = Object.fromEntries(offers.map((o) => [o.id, []]));
  const scores: Record<string, number> = {};
  if (!offers.length) return { tags, bestValueId: null, scores };

  const minP = Math.min(...offers.map((o) => o.priceMinor));
  const ratings = offers.map((o) => weightedRating(o.ratingAvg, o.ratingCount));
  const starts = offers.map((o) => time(o.startsAt)).map((t) => (t === null ? null : Math.max(t, now)));
  const known = starts.filter((t): t is number => t !== null);
  const minS = known.length ? Math.min(...known) : null;

  offers.forEach((o, i) => {
    // Each part is 0…1 (1 = best among these offers).
    // Proportional, not ranked: 480 lei next to 450 lei scores ~0.94, not 0 (small gaps stay small).
    const price = o.priceMinor > 0 ? minP / o.priceMinor : 1;
    const rating = (ratings[i] - 1) / 4;
    const experience = Math.min(o.completedJobs, 20) / 20 + (o.verified ? 0.1 : 0);
    // Each week later than the soonest offer halves the start score.
    const start = starts[i] === null || minS === null ? 0.3 : 1 / (1 + (starts[i]! - minS) / (7 * 864e5));
    const reply = o.avgResponseMinutes === null ? 0.3 : o.avgResponseMinutes <= 60 ? 1 : o.avgResponseMinutes <= 240 ? 0.6 : 0.2;
    const w = BEST_VALUE_WEIGHTS;
    scores[o.id] = Math.round((w.price * price + w.rating * rating + w.experience * Math.min(experience, 1) + w.start * start + w.reply * reply) * 100) / 100;
  });

  if (offers.length >= 2) {
    // Ties keep the earliest offer (the first one in the list).
    const cheapest = offers.reduce((a, b) => (b.priceMinor < a.priceMinor ? b : a));
    if (offers.filter((o) => o.priceMinor === cheapest.priceMinor).length === 1) tags[cheapest.id].push('cheapest');
    const topIdx = ratings.indexOf(Math.max(...ratings));
    if (offers[topIdx].ratingCount > 0 && ratings.filter((r) => r === ratings[topIdx]).length === 1) tags[offers[topIdx].id].push('top_rated');
    if (minS !== null && starts.filter((t) => t === minS).length === 1) tags[offers[starts.indexOf(minS)].id].push('soonest');
  }
  offers.forEach((o) => { if (o.avgResponseMinutes !== null && o.avgResponseMinutes <= 60) tags[o.id].push('fast_reply'); });

  let bestValueId: string | null = null;
  if (offers.length >= 2) {
    bestValueId = offers.reduce((a, b) => (scores[b.id] > scores[a.id] ? b : a)).id;
    tags[bestValueId].unshift('best_value');
  }
  return { tags, bestValueId, scores };
}

/** Labels (English keys, translated by the apps). */
export const OFFER_TAG_LABELS: Record<OfferTag, { icon: string; label: string }> = {
  best_value: { icon: '⭐', label: 'Best value' },
  cheapest: { icon: '💰', label: 'Lowest price' },
  top_rated: { icon: '★', label: 'Top rated' },
  soonest: { icon: '📅', label: 'Can start first' },
  fast_reply: { icon: '⚡', label: 'Replies fast' },
};

/**
 * "Book again" reminders: for services people need regularly, how many days after a finished job the customer
 * is asked once whether they want the same professional again. Other services get no reminder.
 */
export const REBOOK_AFTER_DAYS: Record<string, number> = {
  cleaning: 14, gardening: 21, 'pet-care': 7, babysitting: 14, 'elderly-care': 14,
  massage: 30, hairdressing: 42, 'beauty-services': 30, makeup: 60, 'fitness-coaching': 7,
  'private-tutoring': 7, languages: 7, 'music-lessons': 7, 'homework-help': 7, 'art-lessons': 7, 'dance-lessons': 7, 'speech-therapy': 7,
  'vehicle-detailing': 90, 'tire-services': 180, 'pest-control': 180, 'heating-cooling': 365, 'car-ac': 365,
};

/** Private customer ratings by professionals: what they can say (English keys, translated by the apps). */
export const CUSTOMER_TAG_LABELS: Record<string, { icon: string; label: string }> = {
  clear: { icon: '📝', label: 'Clear about the job' },
  punctual: { icon: '⏰', label: 'On time, easy to reach' },
  paid_on_time: { icon: '💵', label: 'Paid on time' },
  respectful: { icon: '🤝', label: 'Respectful' },
  good_access: { icon: '🚪', label: 'Easy access to the place' },
};
export const CUSTOMER_FLAG_LABELS: Record<string, { icon: string; label: string }> = {
  no_show: { icon: '🚫', label: 'Did not show up' },
  late_payment: { icon: '⏳', label: 'Paid late' },
  not_paid: { icon: '💸', label: 'Did not pay' },
  rude: { icon: '⚠️', label: 'Rude or abusive' },
  scope_changed: { icon: '🔀', label: 'Kept changing the job' },
};
