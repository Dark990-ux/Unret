import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { SERVER_RO, translateServerText as tr } from '@unret/shared';

/** Notifications are written in English on the server and sent in Romanian to Romanian users. */
describe('server texts in Romanian', () => {
  it('translates fixed and changing texts, including the parts inside', () => {
    expect(tr('Your offer was accepted! 🎉', 'ro')).toBe('Oferta ta a fost acceptată! 🎉');
    expect(tr('New offer for "Montaj prize"', 'ro')).toBe('Ofertă nouă pentru „Montaj prize”');
    expect(tr('Electric Dumitrescu is on the way 🚗', 'ro')).toBe('Electric Dumitrescu e pe drum 🚗');
    expect(tr('Arrives in about 15 min (around 08:57) · "Schimb prize"', 'ro')).toBe('Ajunge în aproximativ 15 min (pe la 08:57) · „Schimb prize”');
    expect(tr('It\'s been 2 weeks since "Curățenie". Book again in one tap.', 'ro')).toBe('Au trecut 2 săptămâni de la „Curățenie”. Rezervi din nou dintr-o atingere.');
    expect(tr('"Schimb prize" was cancelled by the professional. Reason: Bolnav', 'ro')).toBe('„Schimb prize” a fost anulată de profesionist. Motiv: Bolnav');
    expect(tr('Payment received. Up to 40 new requests per day, and customers see you higher in search.', 'ro')).toBe('Plată primită. Până la 40 de cereri noi pe zi, iar clienții te văd mai sus în căutare.');
    expect(tr('Servicii electrice · București · 5 km away', 'ro')).toBe('Servicii electrice · București · la 5 km');
    expect(tr('Proposed change: price RON 100.00 → RON 150.00, scope. Your approval is required.', 'ro')).toBe('Modificare propusă: preț RON 100.00 → RON 150.00, ce include lucrarea. Este nevoie de acordul tău.');
    expect(tr('Up to 8 new requests per day.', 'ro')).toBe('Până la 8 cereri noi pe zi.');
    expect(tr('Servicii electrice · București · 25 km away', 'ro')).toBe('Servicii electrice · București · la 25 de km');
    expect(tr('Identity verification approved ✓', 'ro')).toBe('Verificarea identității aprobată ✓');
  });

  it('leaves other languages and unknown texts (e.g. a person\'s own words) alone', () => {
    expect(tr('Your offer was accepted! 🎉', 'en')).toBe('Your offer was accepted! 🎉');
    expect(tr('Bună ziua, vin mâine la 9.', 'ro')).toBe('Bună ziua, vin mâine la 9.');
  });

  it('every fixed notification text in the server code has a Romanian version', () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); });
    walk(join(__dirname, '../../src/modules'));
    const known = new Set(SERVER_RO.map(([en]) => en));
    const missing: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      // title: '…' / body: '…' inside notify({ … }) calls, and the texts passed to notifyStatus / notifyChange / notifyStaff / tellPerson.
      for (const m of src.matchAll(/notify\(\{[\s\S]{0,400}?\}\)/g)) {
        for (const t of m[0].matchAll(/(?:title|body): '((?:[^'\\]|\\.)+)'/g)) if (!known.has(t[1].replace(/\\'/g, "'"))) missing.push(`${f.split('/src/')[1]}: ${t[1]}`);
      }
      // Sentences only (a capital letter, then at least one more word), not code words such as 'accept'.
      for (const call of src.matchAll(/this\.(?:notifyStatus|notifyChange|notifyStaff|tellPerson)\(([^;`]*?)\);/g))
        for (const m of call[1].matchAll(/'([A-Z](?:[^'\\]|\\.)*?\s\S(?:[^'\\]|\\.)*?)'/g)) if (!known.has(m[1].replace(/\\'/g, "'"))) missing.push(`${f.split('/src/')[1]}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });
});
