import { fold, searchWords, textMatch } from '../../src/modules/professionals/professionals.service';

const pro = (o: { name?: string; business?: string; headline?: string; bio?: string; services?: { slug: string; name: string; custom?: string; desc?: string }[] }) => ({
  businessName: o.business ?? null, headline: o.headline ?? null, biography: o.bio ?? null, city: 'București', user: { name: o.name ?? 'Test Pro' },
  services: (o.services ?? []).map((s, i) => ({ categoryId: `c${i}`, customName: s.custom ?? null, description: s.desc ?? null, isPrimary: i === 0, category: { slug: s.slug, translations: [{ name: s.name }] } })),
});

describe('search words', () => {
  it('removes diacritics and filler words', () => {
    expect(fold('Instalații ȘI Coș')).toBe('instalatii si cos');
    expect(searchWords('Caut un instalator pentru baie')).toEqual(['instalator', 'baie']);
  });
  it('empty search → no words', () => expect(searchWords('  ')).toEqual([]));
});

describe('matching a professional to the words typed', () => {
  const plumber = pro({ business: 'AquaFix Instalații', services: [{ slug: 'plumbing', name: 'Instalații sanitare' }] });
  const tuner = pro({ name: 'Octavian Rusu', services: [{ slug: 'other', name: 'Alt serviciu', custom: 'Acordaj pian' }] });
  const electrician = pro({ business: 'Electric Dumitrescu', services: [{ slug: 'electrical', name: 'Servicii electrice' }] });
  const chimney = pro({ name: 'Ionel Cozma', services: [{ slug: 'other', name: 'Alt serviciu', custom: 'Curățare coș de fum' }] });
  const score = (q: string, p: any) => textMatch(searchWords(q), p).score;

  it('works without diacritics', () => expect(score('instalatii', plumber)).toBe(1));
  it('finds services that are not in the catalog', () => expect(score('pian', tuner)).toBeGreaterThan(0));
  it('English words find Romanian profiles', () => {
    expect(score('piano tuning', tuner)).toBeGreaterThan(0);
    expect(score('chimney sweep', chimney)).toBeGreaterThan(0);
  });
  it('short words must be whole words ("cos" ≠ "Cosmin")', () => expect(score('cos', pro({ name: 'Cosmin Ene', services: [{ slug: 'videography', name: 'Filmare' }] }))).toBe(0));
  it('"lectii" does not match "electric"', () => expect(score('lectii', electrician)).toBe(0));
  it('no match → 0', () => expect(score('masaj', plumber)).toBe(0));
});
