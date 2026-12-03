import { categoryMatches } from '@unret/shared';

describe('service search on professional sign-up', () => {
  const plumbing = ['Instalații sanitare', 'Plumbing', 'Casă și reparații', 'Home & repairs'];
  it('ignores diacritics and case, and matches the start of words', () => {
    expect(categoryMatches('instalatii', plumbing)).toBe(true);
    expect(categoryMatches('SANIT', plumbing)).toBe(true);
    expect(categoryMatches('inst sanit', plumbing)).toBe(true);
  });
  it('finds a service by its name in the other language or by its group', () => {
    expect(categoryMatches('plumb', plumbing)).toBe(true);
    expect(categoryMatches('reparatii', plumbing)).toBe(true);
  });
  it('matches by stem: plumber → Plumbing, electrician → Electrical', () => {
    expect(categoryMatches('plumber', plumbing)).toBe(true);
    expect(categoryMatches('electrician', ['Instalații electrice', 'Electrical services'])).toBe(true);
    expect(categoryMatches('painter', plumbing)).toBe(false);
  });
  it('every word must match; empty search shows everything', () => {
    expect(categoryMatches('instalatii electrice', plumbing)).toBe(false);
    expect(categoryMatches('tatii', plumbing)).toBe(false);
    expect(categoryMatches('  ', plumbing)).toBe(true);
  });
});
