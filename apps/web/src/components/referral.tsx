'use client';

const KEY = 'unret.ref';
/** The invitation code someone arrived with (kept for 30 days, until they sign up). */
export function savedReferral(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && Date.now() - v.at < 30 * 864e5 ? v.code : null;
  } catch { return null; }
}
export function saveReferral(code: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ code: code.toUpperCase(), at: Date.now() })); } catch { /* private mode */ }
}
export function clearReferral() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
