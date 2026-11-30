import { compareOffers, weightedRating } from '@unret/shared';

const day = 864e5, now = Date.UTC(2026, 11, 1, 9);
const offer = (id: string, o: Partial<Parameters<typeof compareOffers>[0][number]> = {}) => ({
  id, priceMinor: 50000, startsAt: new Date(now + 3 * day), ratingAvg: 4.6, ratingCount: 10, completedJobs: 10, avgResponseMinutes: 120, materialsIncluded: false, verified: true, ...o,
});

describe('comparing offers', () => {
  it('a single offer gets no "best value" (nothing to compare)', () => {
    const c = compareOffers([offer('a')], now);
    expect(c.bestValueId).toBeNull();
    expect(c.tags.a).toEqual([]);
  });

  it('marks the lowest price, the top rated, the soonest and fast repliers', () => {
    const c = compareOffers([
      offer('cheap', { priceMinor: 30000 }),
      offer('star', { ratingAvg: 5, ratingCount: 40, avgResponseMinutes: 30 }),
      offer('soon', { startsAt: new Date(now + day) }),
    ], now);
    expect(c.tags.cheap).toContain('cheapest');
    expect(c.tags.star).toEqual(expect.arrayContaining(['top_rated', 'fast_reply']));
    expect(c.tags.soon).toContain('soonest');
    expect(Object.values(c.tags).flat().filter((t) => t === 'best_value')).toHaveLength(1);
  });

  it('best value is not simply the cheapest: a slightly dearer, much better professional can win', () => {
    const c = compareOffers([
      offer('unknown', { priceMinor: 45000, ratingAvg: 0, ratingCount: 0, completedJobs: 0, verified: false, avgResponseMinutes: null }),
      offer('pro', { priceMinor: 48000, ratingAvg: 4.9, ratingCount: 60, completedJobs: 80, avgResponseMinutes: 20 }),
    ], now);
    expect(c.bestValueId).toBe('pro');
    expect(c.tags.unknown).toContain('cheapest');
  });

  it('…but a much cheaper offer from a decent professional wins over a far more expensive one', () => {
    const c = compareOffers([
      offer('fair', { priceMinor: 30000, ratingAvg: 4.6, ratingCount: 15 }),
      offer('pricey', { priceMinor: 90000, ratingAvg: 4.8, ratingCount: 20 }),
    ], now);
    expect(c.bestValueId).toBe('fair');
  });

  it('ties are not tagged (no "lowest price" when two offers cost the same)', () => {
    const c = compareOffers([offer('a', { priceMinor: 40000 }), offer('b', { priceMinor: 40000 })], now);
    expect([...c.tags.a, ...c.tags.b]).not.toContain('cheapest');
  });

  it('a single 5★ review does not beat many 4.8★ reviews', () => {
    expect(weightedRating(5, 1)).toBeLessThan(weightedRating(4.8, 50));
  });

  it('offers without a date still compare; past dates count as "now"', () => {
    const c = compareOffers([offer('a', { startsAt: null }), offer('b', { startsAt: new Date(now - day) })], now);
    expect(c.tags.b).toContain('soonest');
    expect(c.scores.a).toBeGreaterThan(0);
  });
});
