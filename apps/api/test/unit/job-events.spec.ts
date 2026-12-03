import { jobEventNote, jobEventText, jobEventTitle, translate } from '@unret/shared';

const t = (s: string) => translate('ro', s);
const plain = (s: string | null) => (s ?? '').replace(/\u00a0|\u202f/g, ' ');

describe('job history notes', () => {
  it('are stored as a key with values and shown in the reader’s language', () => {
    const e = jobEventNote('Deposit {amount} → {destination}', { amount: { money: 7887, currency: 'RON' }, destination: 'IBAN •••• 0000' });
    expect(e.data).toEqual({ key: 'Deposit {amount} → {destination}', vars: { amount: { money: 7887, currency: 'RON' }, destination: 'IBAN •••• 0000' } });
    expect(plain(jobEventText(e, 'ro', 'ro-RO'))).toBe('Avans 78,87 RON → IBAN •••• 0000');
    expect(plain(jobEventText(e, 'en', 'en-GB'))).toMatch(/^Deposit RON ?78\.87 → IBAN •••• 0000$/);
  });

  it('show dates in the reader’s time zone, not UTC', () => {
    const e = jobEventNote('Reminder {n} · the job ended on {date} · waiting for the customer', { n: 1, date: { date: '2026-11-27T02:20:00Z' } });
    expect(e.note).toContain('UTC');
    const ro = jobEventText(e, 'ro', 'ro-RO')!;
    expect(ro).toMatch(/^Mementoul 1 · lucrarea s-a încheiat pe 27 nov\. 2026, \d\d:20 · așteptăm clientul$/);
    expect(ro).not.toContain('UTC');
  });

  it('translate notes written before the key was stored', () => {
    const old = (note: string, type = 'X') => jobEventText({ type, note }, 'ro');
    expect(old('Offer v2 accepted')).toBe('Oferta v2 a fost acceptată');
    expect(old('customer confirmed completion')).toBe('Clientul a confirmat finalizarea');
    expect(old('Both parties confirmed')).toBe('Ambele părți au confirmat');
    expect(old('Sent to the UNRET team · ticket #1038')).toBe('Trimis echipei UNRET · solicitarea #1038');
    expect(old('78,87 RON · deposit → IBAN •••• 0000')).toBe('Avans 78,87 RON → IBAN •••• 0000');
    expect(old('Reminder 1 · job ended 2026-11-27 02:20 UTC · waiting for customer and professional')).toMatch(/^Mementoul 1 · .* · așteptăm clientul și profesionistul$/);
    expect(old('PLATFORM')).toBe('Metodă nouă: Prin UNRET');
  });

  it('never change words a person typed', () => {
    expect(jobEventText({ type: 'CHANGE_PROPOSED', note: 'Offer v1 accepted → please' }, 'ro')).toBe('Offer v1 accepted → please');
    expect(jobEventText({ type: 'CANCELLED_BY_CUSTOMER', note: 'Nu mai am nevoie' }, 'ro')).toBe('Nu mai am nevoie');
  });

  it('give every entry a translated title', () => {
    expect(jobEventTitle({ type: 'STATUS_CHANGE', toStatus: 'COMPLETED' }, t)).toBe('Stare: Finalizată');
    expect(jobEventTitle({ type: 'ON_THE_WAY' }, t)).toBe('Pe drum');
    expect(jobEventTitle({ type: 'CREATED', toStatus: 'ACCEPTED' }, t)).toBe(translate('ro', 'Job created from accepted offer'));
  });
});
