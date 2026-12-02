/**
 * Contact details (phone numbers, email addresses, messenger links) are hidden in messages, requests, offers and
 * public profiles until the customer and the professional have an accepted job together. This keeps both of them
 * inside UNRET's protection (payments, reviews, support) — and the platform's income.
 * The same rules run on the server (which decides) and in the apps (which warn while typing).
 */
export const CONTACT_PLACEHOLDER = '[📵 ···]';

export type ContactKind = 'phone' | 'email' | 'link';

// A run of digits with spaces, dots, dashes, slashes or brackets between them, optionally starting with + or 00.
const PHONE_RUN = /(?:\+|\b00)?\(?\d[\d\s.\-/()]{7,}\d/g;
const EMAIL = /[A-Z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Z0-9.-]+\s*(?:\.|\(dot\)|\[dot\])\s*[A-Z]{2,}/gi;
const LINK = /(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com|t\.me|telegram\.me|m\.me|messenger\.com|viber\.click|signal\.me|instagram\.com|facebook\.com|fb\.com|fb\.me|tiktok\.com|linktr\.ee)(?:\/[^\s]*?)?(?=[.,;:!?)\]]*(?:\s|$))/gi;

/** A digit run is a phone number when it has 9–13 digits and looks like one (+…, 00…, 0…, or 40 7…). Prices, dates and amounts are left alone. */
function isPhone(raw: string) {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 13) return false;
  const start = raw.trim();
  if (start.startsWith('+') || start.startsWith('00')) return true;
  if (/^0[1-9]/.test(digits)) return true; // Romanian national format: 07…, 02…, 03… (also typed as "0 7 2 2 …")
  return /^40\s?7/.test(digits.slice(0, 3)) && digits.length === 11;
}

/** Hides contact details. `found` lists what kind of details were hidden (empty when nothing was). */
export function maskContacts(text: string): { text: string; found: ContactKind[] } {
  if (!text) return { text, found: [] };
  const found = new Set<ContactKind>();
  let out = text.replace(LINK, () => { found.add('link'); return CONTACT_PLACEHOLDER; });
  out = out.replace(EMAIL, () => { found.add('email'); return CONTACT_PLACEHOLDER; });
  out = out.replace(PHONE_RUN, (m) => {
    if (!isPhone(m)) return m;
    found.add('phone');
    // Keep the spacing around the number.
    const lead = m.match(/^\s*/)![0];
    const trail = m.match(/\s*$/)![0];
    return `${lead}${CONTACT_PLACEHOLDER}${trail}`;
  });
  return { text: out, found: [...found] };
}

/** Whether a text contains contact details (for a warning while typing). */
export const hasContacts = (text: string) => maskContacts(text).found.length > 0;
