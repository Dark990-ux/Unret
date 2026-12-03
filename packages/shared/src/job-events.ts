import { translate, Locale } from './i18n';
import { formatMoney } from './money';

/**
 * Notes in a job's history ("Offer v1 accepted", "Reminder 1 · job ended …").
 *
 * The server stores a message key (an English template) and its values; each screen turns them into text
 * in the reader's language, with amounts and dates in the reader's format and time zone. Words a person
 * typed (a reason, a dispute) are stored as plain text and shown as written.
 */
export type JobEventVar =
  | string
  | number
  | { money: number; currency: string } // an amount, formatted for the reader
  | { date: string } // ISO time, shown in the reader's time zone
  | { t: string }; // a word or phrase to translate (e.g. a payment method)
export interface JobEventData { key: string; vars?: Record<string, JobEventVar> }

/** Every system note. The key is the English text; Romanian is in i18n/ro.ts. */
export const JOB_EVENT_NOTES = [
  'Offer v{revision} accepted',
  'Appointment from offer reserved',
  'Booked instantly at the listed price',
  'Appointment reserved',
  'Appointment agreed',
  'The customer confirmed completion',
  'The professional confirmed completion',
  'Both parties confirmed',
  'No customer response within {days} days',
  'Arrives in about {minutes} min',
  'The professional arrived',
  'Assigned to team member',
  'Booking declined by the professional',
  'Booking declined: {reason}',
  'New method: {method}',
  '{amount}',
  'Deposit {amount}',
  '{amount} · cash',
  '{amount} · bank transfer',
  '{amount} → {destination}',
  'Deposit {amount} → {destination}',
  '{amount} · {reason}',
  'Reminder {n} · the job ended on {date} · waiting for the customer',
  'Reminder {n} · the job ended on {date} · waiting for the professional',
  'Reminder {n} · the job ended on {date} · waiting for the customer and the professional',
  'Sent to the UNRET team · ticket #{number}',
  'Payment complete',
  'Started without an agreed appointment · the start time was saved as the appointment',
] as const;
export type JobEventNoteKey = (typeof JOB_EVENT_NOTES)[number];

/** Words used inside notes (translated on their own). */
export const JOB_EVENT_WORDS = ['Through UNRET', 'Card / bank transfer', 'Cash', 'Booking declined by the professional', 'Job cancelled by the customer', 'Job cancelled by the professional', 'Dispute resolved by cancelling the job', 'Cancelled by UNRET support'] as const;
const METHOD_WORDS: Record<string, string> = { PLATFORM: 'Through UNRET', CARD_TRANSFER: 'Card / bank transfer', TRANSFER: 'Card / bank transfer', CASH: 'Cash' };

/** For the server: the stored data and an English note (for exports, logs and older screens). */
export function jobEventNote(key: JobEventNoteKey, vars?: Record<string, JobEventVar>): { note: string; data: JobEventData } {
  const data: JobEventData = vars ? { key, vars } : { key };
  return { note: renderJobEventNote(data, 'en', 'en-GB', 'UTC'), data };
}

export const paymentMethodWord = (method: string): JobEventVar => ({ t: METHOD_WORDS[method] ?? method });

/** The note in the reader's language. `intl` is the number/date locale (e.g. "ro-RO"), `timeZone` the reader's (default: the device's). */
export function renderJobEventNote(data: JobEventData, locale: Locale, intl = locale === 'ro' ? 'ro-RO' : 'en-GB', timeZone?: string): string {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(data.vars ?? {})) {
    if (typeof v === 'string' || typeof v === 'number') vars[k] = String(v);
    else if ('money' in v) vars[k] = formatMoney(v.money, v.currency, intl);
    else if ('date' in v) vars[k] = new Intl.DateTimeFormat(intl, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(v.date)) + (timeZone === 'UTC' ? ' UTC' : '');
    else vars[k] = translate(locale, v.t);
  }
  return translate(locale, data.key, vars);
}

// Notes written before the key was stored: recognise the old English texts.
const LEGACY: [RegExp, (m: RegExpExecArray) => JobEventData][] = [
  [/^Offer v(\d+) accepted$/, (m) => ({ key: 'Offer v{revision} accepted', vars: { revision: m[1] } })],
  [/^customer confirmed completion$/, () => ({ key: 'The customer confirmed completion' })],
  [/^professional confirmed completion$/, () => ({ key: 'The professional confirmed completion' })],
  [/^No customer response within (\d+) days$/, (m) => ({ key: 'No customer response within {days} days', vars: { days: m[1] } })],
  [/^Arrives in about (\d+) min$/, (m) => ({ key: 'Arrives in about {minutes} min', vars: { minutes: m[1] } })],
  [/^Booking declined: (.+)$/s, (m) => ({ key: 'Booking declined: {reason}', vars: { reason: m[1] } })],
  [/^(PLATFORM|CARD_TRANSFER|TRANSFER|CASH)$/, (m) => ({ key: 'New method: {method}', vars: { method: paymentMethodWord(m[1]) } })],
  [/^Sent to the UNRET team · ticket #(\d+)$/, (m) => ({ key: 'Sent to the UNRET team · ticket #{number}', vars: { number: m[1] } })],
  [/^Reminder (\d+) · job ended (\d{4}-\d\d-\d\d \d\d:\d\d) UTC · waiting for (.+)$/, (m) => ({
    key: m[3] === 'customer' ? 'Reminder {n} · the job ended on {date} · waiting for the customer' : m[3] === 'professional' ? 'Reminder {n} · the job ended on {date} · waiting for the professional' : 'Reminder {n} · the job ended on {date} · waiting for the customer and the professional',
    vars: { n: m[1], date: { date: m[2].replace(' ', 'T') + ':00Z' } },
  })],
  [/^(.+?) · deposit → (.+)$/, (m) => ({ key: 'Deposit {amount} → {destination}', vars: { amount: m[1], destination: m[2] } })],
  [/^(.+?) → (.+)$/, (m) => ({ key: '{amount} → {destination}', vars: { amount: m[1], destination: m[2] } })],
  [/^(.+?) · deposit$/, (m) => ({ key: 'Deposit {amount}', vars: { amount: m[1] } })],
  [/^(.+?) · cash$/, (m) => ({ key: '{amount} · cash', vars: { amount: m[1] } })],
  [/^(.+?) · transfer$/, (m) => ({ key: '{amount} · bank transfer', vars: { amount: m[1] } })],
];

// History entries whose note is what a person typed: never reinterpreted.
const TYPED_BY_PEOPLE = new Set(['CHANGE_PROPOSED', 'CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_PROFESSIONAL', 'DISPUTE_OPENED', 'DISPUTE_RESOLVED', 'ADMIN_ACTION']);

/** What a screen shows under a history entry: the translated note, or the person's own words. */
export function jobEventText(e: { type?: string; note?: string | null; data?: unknown }, locale: Locale, intl?: string): string | null {
  const d = e.data as JobEventData | null | undefined;
  if (d && typeof d === 'object' && typeof d.key === 'string') return renderJobEventNote(d, locale, intl);
  if (!e.note) return null;
  if (e.type && TYPED_BY_PEOPLE.has(e.type)) return e.note;
  if ((JOB_EVENT_NOTES as readonly string[]).includes(e.note)) return translate(locale, e.note);
  for (const [re, make] of LEGACY) { const m = re.exec(e.note); if (m) return renderJobEventNote(make(m), locale, intl); }
  return e.note;
}

/** Title of a history entry (English key; translate it with the app's t()). */
export const JOB_EVENT_LABELS: Record<string, string> = {
  CREATED: 'Job created from accepted offer', CONFIRMED: 'Completion confirmed', CHANGE_PROPOSED: 'Change proposed', CHANGE_ACCEPTED: 'Change accepted',
  CHANGE_REJECTED: 'Change declined', CANCELLED_BY_CUSTOMER: 'Cancelled by customer', CANCELLED_BY_PROFESSIONAL: 'Cancelled by professional',
  DISPUTE_OPENED: 'Dispute opened', DISPUTE_RESOLVED: 'Dispute resolved', AUTO_COMPLETED: 'Completed automatically', ASSIGNED: 'Assigned to team member',
  ON_THE_WAY: 'On the way', ETA_UPDATED: 'New arrival time', ARRIVED: 'Arrived', BOOKING_DECLINED: 'Booking declined', ADMIN_ACTION: 'Changed by the UNRET team',
  PAYMENT_RECORDED: 'Payment recorded', PAYMENT_SUCCEEDED: 'Paid through UNRET (held until the job is done)',
  PAYMENT_MARKED_PAID: 'Customer says the payment was sent', PAYMENT_CONFIRMED: 'Professional confirmed receiving the payment',
  PAYOUT_SENT: 'Payment sent to the professional', PAYMENT_REFUNDED: 'Payment refunded to the customer', PAYMENT_METHOD_CHANGED: 'Payment method changed',
  PAYMENT_REMINDER: 'Payment reminder sent', PAYMENT_ESCALATED: 'Sent to the UNRET team to check the payment', PAYMENT_FOLLOW_UP_CLOSED: 'Payment complete — reminders stopped',
};
export const JOB_STATUS_LABELS: Record<string, string> = { REQUESTED: 'Requested', ACCEPTED: 'Accepted', SCHEDULED: 'Scheduled', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled', DISPUTED: 'Disputed' };

/** The entry's title: "Status: Completed" for status changes, else its label. */
export function jobEventTitle(e: { type: string; toStatus?: string | null }, t: (s: string) => string): string {
  if (JOB_EVENT_LABELS[e.type] && e.type !== 'STATUS_CHANGE') return t(JOB_EVENT_LABELS[e.type]);
  if (e.toStatus) return `${t('Status')}: ${t(JOB_STATUS_LABELS[e.toStatus] ?? e.toStatus)}`;
  return t(e.type.charAt(0) + e.type.slice(1).toLowerCase().replace(/_/g, ' '));
}
