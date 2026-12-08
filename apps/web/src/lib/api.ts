'use client';

import { ro } from './messages/ro';
import { setConnection } from './connection';

const BASE = '/api/v1';

/** Messages made here (not by the server) in the person's language. */
function localText(en: string) {
  try { return localStorage.getItem('unret.locale') === 'en' ? en : (ro as Record<string, string>)[en] ?? en; } catch { return en; }
}
export const OFFLINE_MESSAGE = 'No internet connection. Check that you are online, then try again.';
export const UNREACHABLE_MESSAGE = 'UNRET can’t be reached right now. Please try again in a moment.';
// The long-lived session key is in an HttpOnly cookie (page scripts can't read it); the short-lived access key
// is kept only in memory. `unret.signedIn` only remembers that there is a session to resume (no secret).
const MARK = 'unret.signedIn';
const OLD_KEY = 'unret.session'; // older versions kept both keys here; moved to the cookie on first use

export interface Session { accessToken: string }

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

let accessToken: string | null = null;

function store(fn: (s: Storage) => unknown) {
  try { return fn(localStorage); } catch { return null; /* storage unavailable */ }
}
const hasSession = () => !!store((s) => s.getItem(MARK) === '1' || s.getItem(OLD_KEY));

export function saveSession(s: Session | null) {
  const changed = !!accessToken !== !!s;
  accessToken = s?.accessToken ?? null;
  store((ls) => { if (s) ls.setItem(MARK, '1'); else ls.removeItem(MARK); ls.removeItem(OLD_KEY); });
  if (changed) window.dispatchEvent(new Event('unret:session'));
}

// Signing out in another tab signs out here too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === MARK && e.newValue !== '1' && accessToken) { accessToken = null; window.dispatchEvent(new Event('unret:session')); }
  });
}

export function getAccessToken() {
  return accessToken;
}

/** Whether there is (or may be) a signed-in session in this browser. */
export function hasSavedSession() {
  return !!accessToken || hasSession();
}

const SESSION_HEADERS = { 'content-type': 'application/json', 'x-session': 'cookie' };
const oldKey = (): string | undefined => (store((s) => JSON.parse(s.getItem(OLD_KEY) || 'null')?.refreshToken) as string | null) ?? undefined;

let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  if (!hasSession()) return false;
  refreshing ??= (async () => {
    try {
      const old = oldKey();
      const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: SESSION_HEADERS, body: JSON.stringify(old ? { refreshToken: old } : {}) });
      if (!res.ok) {
        // Only "signed out / expired" ends the session. A busy or broken server (429, 5xx) keeps it, to try again later.
        if (res.status === 401 || res.status === 403) saveSession(null);
        return false;
      }
      saveSession(await res.json());
      return true;
    } catch {
      return false; // no connection
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

/** Seconds left on the short-lived access key (0 if none or unreadable). */
function secondsLeft(token: string | null) {
  if (!token) return 0;
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp - Date.now() / 1000; } catch { return 0; }
}

/**
 * Makes sure the access key is valid for at least another minute (renewing it with the session cookie if not).
 * Used before reconnecting the live connection and when the tab comes back into view.
 */
export async function ensureFreshSession(): Promise<boolean> {
  if (!hasSession()) return false;
  if (secondsLeft(accessToken) > 60) return true;
  return refresh();
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData; query?: Record<string, unknown> } = {}): Promise<T> {
  const qs = opts.query
    ? '?' + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString()
    : '';
  // Opening the site: resume the session from the cookie before the first request.
  if (!accessToken && hasSession() && !path.startsWith('/auth/')) await refresh();
  const doFetch = () => {
    const token = getAccessToken();
    const headers: Record<string, string> = { 'x-session': 'cookie' };
    if (token) headers.authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    return fetch(`${BASE}${path}${qs}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  };
  let res: Response;
  try {
    res = await doFetch();
  } catch {
    // The request never got an answer: no internet, or the server is down.
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    setConnection(offline ? 'offline' : 'unreachable');
    throw new ApiError(0, localText(offline ? OFFLINE_MESSAGE : UNREACHABLE_MESSAGE));
  }
  if (res.status === 401 && hasSession() && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
    if (await refresh()) res = await doFetch();
  }
  const text = await res.text();
  if ([502, 503, 504].includes(res.status) || (res.status === 500 && !text.trimStart().startsWith('{'))) {
    // The website answered but the UNRET server behind it didn't.
    setConnection('unreachable');
    throw new ApiError(503, localText(UNREACHABLE_MESSAGE));
  }
  setConnection('online');
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('. ') : data?.message ?? res.statusText;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

function safeJson(t: string) {
  try {
    return JSON.parse(t);
  } catch {
    return { message: t };
  }
}

export async function upload(file: File, purpose: 'avatar' | 'portfolio' | 'request' | 'message' | 'verification' | 'logo' | 'job' | 'voice') {
  const form = new FormData();
  form.append('file', file);
  form.append('purpose', purpose);
  return api<{ key: string; name: string; mime: string; url: string }>('/files', { form });
}

export async function logout() {
  const old = oldKey();
  await fetch(`${BASE}/auth/logout`, { method: 'POST', headers: SESSION_HEADERS, body: JSON.stringify(old ? { refreshToken: old } : {}) }).catch(() => undefined);
  saveSession(null);
}

/** Downloads a file from the API (e.g. a CSV export) with the signed-in session, and saves it under `filename`. */
export async function download(path: string, filename: string, query: Record<string, unknown> = {}) {
  const qs = '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();
  if (!accessToken) await refresh();
  const get = () => fetch(`${BASE}${path}${qs}`, { headers: getAccessToken() ? { authorization: `Bearer ${getAccessToken()}` } : {} });
  let res = await get();
  if (res.status === 401 && (await refresh())) res = await get();
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => null))?.message ?? 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
