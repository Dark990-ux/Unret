'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';

/**
 * Cookie / storage consent (GDPR + ePrivacy, Legea 506/2004).
 *
 * Today UNRET stores only what the site needs to work (login, language, customer/professional mode),
 * which needs no consent — so people only see a short notice. If optional tools are added later
 * (analytics, advertising), list them in OPTIONAL: the banner then offers a real choice, everything
 * optional stays off until the person agrees, and code checks `hasConsent('analytics')` first.
 */
export type ConsentCategory = 'analytics' | 'marketing';
export const OPTIONAL: { id: ConsentCategory; label: string; description: string }[] = [
  // { id: 'analytics', label: 'Statistics', description: 'Anonymous visit statistics that help us improve UNRET.' },
];

const KEY = 'unret.consent';
const VERSION = 1;
type Stored = { v: number; at: string; choices: Partial<Record<ConsentCategory, boolean>> };

function read(): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    // Choices are asked again after 12 months (as the cookie policy says).
    return s && s.v === VERSION && Date.now() - new Date(s.at).getTime() < 365 * 864e5 ? s : null;
  } catch { return null; }
}
function save(choices: Stored['choices']) {
  try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, at: new Date().toISOString(), choices })); } catch { /* private mode */ }
  window.dispatchEvent(new Event('unret:consent'));
}

/** Whether the person agreed to an optional category. Always false until they do. */
export function hasConsent(c: ConsentCategory) {
  return typeof window !== 'undefined' && !!read()?.choices[c];
}
/** Opens the banner again (e.g. from the cookie policy page or the footer). */
export function openConsent() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  window.dispatchEvent(new Event('unret:consent'));
}

export function ConsentBanner() {
  const { t } = useT();
  const [show, setShow] = useState(false);
  const [details, setDetails] = useState(false);
  const [choices, setChoices] = useState<Stored['choices']>({});
  useEffect(() => {
    const check = () => setShow(!read());
    check();
    window.addEventListener('unret:consent', check);
    return () => window.removeEventListener('unret:consent', check);
  }, []);
  if (!show) return null;
  const optional = OPTIONAL.length > 0;
  return (
    <div role="dialog" aria-live="polite" aria-label={t('Cookies and storage')} data-testid="consent"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-surface-line bg-white/95 p-4 shadow-[0_-8px_24px_rgba(20,20,58,0.08)] backdrop-blur dark:border-white/10 dark:bg-[#14152b]/95 sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-md sm:rounded-2xl sm:border">
      <p className="text-sm font-semibold text-ink dark:text-white">🍪 {t('Cookies and storage')}</p>
      <p className="mt-1 text-sm text-ink-soft dark:text-white/70">
        {optional
          ? t('We use what is needed for the site to work. With your agreement we would also use the optional tools below. You can change your mind at any time.')
          : t('UNRET only stores what the site needs to work (your login, language and mode). No advertising and no tracking.')}{' '}
        <Link href="/cookies" className="text-brand-700 underline dark:text-brand-300">{t('Cookie policy')}</Link>
      </p>
      {optional && details && (
        <div className="mt-3 space-y-2">
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked disabled className="mt-1" /><span><b>{t('Necessary')}</b> — {t('login, language, security. Always on.')}</span></label>
          {OPTIONAL.map((o) => (
            <label key={o.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={!!choices[o.id]} onChange={(e) => setChoices({ ...choices, [o.id]: e.target.checked })} />
              <span><b>{t(o.label)}</b> — {t(o.description)}</span>
            </label>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {optional ? (
          <>
            {!details && <button onClick={() => setDetails(true)} className="rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-surface-sunk dark:text-white/80 dark:hover:bg-white/5">{t('Choose')}</button>}
            {details && <button onClick={() => save(choices)} className="rounded-lg border border-surface-line px-3 py-2 text-sm font-medium dark:border-white/15">{t('Save my choices')}</button>}
            {/* "Only necessary" is as easy to pick as "Accept all", as the rules require. */}
            <button onClick={() => save({})} className="rounded-lg border border-surface-line px-3 py-2 text-sm font-medium dark:border-white/15">{t('Only necessary')}</button>
            <button onClick={() => save(Object.fromEntries(OPTIONAL.map((o) => [o.id, true])))} className="rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white">{t('Accept all')}</button>
          </>
        ) : (
          <button onClick={() => save({})} className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white">{t('OK, understood')}</button>
        )}
      </div>
    </div>
  );
}
