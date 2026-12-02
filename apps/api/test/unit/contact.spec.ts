import { CONTACT_PLACEHOLDER as P, maskContacts } from '@unret/shared';

const m = (s: string) => maskContacts(s).text;

describe('hiding contact details before an accepted job', () => {
  it('hides phone numbers in the ways people write them', () => {
    for (const s of ['0722123456', '0722 123 456', '0722.123.456', '0722-123-456', '+40 722 123 456', '+40722123456', '0040 722 123 456', '(0722) 123 456', '021 312 34 56', '0 7 2 2 1 2 3 4 5 6'])
      expect(m(`Sunați-mă la ${s} mâine`)).toBe(`Sunați-mă la ${P} mâine`);
  });

  it('hides emails and messenger links', () => {
    expect(m('scrie-mi pe ion.pop@gmail.com')).toBe(`scrie-mi pe ${P}`);
    expect(m('ion (at) gmail (dot) com')).toBe(P);
    expect(maskContacts('WhatsApp: https://wa.me/40722123456 sau t.me/ionpop').found.sort()).toEqual(['link']);
    expect(m('vezi facebook.com/ion.electric')).toBe(`vezi ${P}`);
  });

  it('leaves prices, dates, amounts, quantities and measurements alone', () => {
    for (const s of ['Prețul este 1 200 lei', 'Data: 2026-12-01', 'Am 3 prize și 2 întrerupătoare', 'Bloc 12, ap. 34, etaj 5', 'Total 12500 RON', 'Suprafață 45.5 mp', 'Între 08:00 și 18:00', 'cod poștal 010101', 'Factura 2026/00123'])
      expect(m(s)).toBe(s);
  });

  it('reports what it found', () => {
    expect(maskContacts('Hello').found).toEqual([]);
    expect(maskContacts('0722 123 456 sau ion@x.ro').found.sort()).toEqual(['email', 'phone']);
  });
});
