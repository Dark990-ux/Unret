import { Locale, translate } from '@unret/shared';
import { secureStorage } from './storage';
import { API_ORIGIN } from './api-origin';
import { deviceIsOnline, setConnection } from './connection';

export { API_ORIGIN };

/** The app's language, for messages made here (not by the server). Set by the language provider. */
let uiLocale: Locale = 'ro';
export function setApiLocale(l: Locale) { uiLocale = l; }
export const OFFLINE_MESSAGE = 'No internet connection. Check that you are online, then try again.';
export const UNREACHABLE_MESSAGE = 'UNRET can’t be reached right now. Please try again in a moment.';
const BASE = `${API_ORIGIN}/api/v1`;
const KEY = 'unret.session';

export interface Session { accessToken: string; refreshToken: string }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let session: Session | null = null;
let loaded = false;
const listeners = new Set<() => void>();

export async function loadSession() {
  if (!loaded) {
    const raw = await secureStorage.get(KEY);
    try { session = raw ? JSON.parse(raw) : null; } catch { session = null; }
    loaded = true;
  }
  return session;
}

export async function saveSession(s: Session | null) {
  session = s;
  loaded = true;
  await secureStorage.set(KEY, s ? JSON.stringify(s) : null);
  listeners.forEach((l) => l());
}

export function onSessionChange(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export const getAccessToken = () => session?.accessToken ?? null;

/** Server file links may be relative (same-origin on web); make them absolute for the device. */
export function absUrl(u: string | null | undefined) {
  if (!u) return null;
  return /^(https?:|blob:|data:|file:)/.test(u) ? u : `${API_ORIGIN}${u}`;
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!session) return false;
  const rt = session.refreshToken;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) });
      // Only "signed out / expired" ends the session. A busy or broken server (429, 5xx) keeps it, to try again later.
      if (!res.ok) { if (res.status === 401 || res.status === 403) await saveSession(null); return false; }
      await saveSession(await res.json());
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

/** Seconds left on the short-lived access key (0 if none or unreadable). */
function secondsLeft(token: string | undefined) {
  if (!token || typeof atob !== 'function') return 0;
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp - Date.now() / 1000; } catch { return 0; }
}

/**
 * Makes sure the access key is valid for at least another minute, renewing it if not. Used when the app comes back
 * from the background and before reconnecting the live connection, so messages keep arriving.
 */
export async function ensureFreshSession(): Promise<boolean> {
  await loadSession();
  if (!session) return false;
  if (secondsLeft(session.accessToken) > 60) return true;
  return refresh();
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData; query?: Record<string, unknown> } = {}): Promise<T> {
  await loadSession();
  const qs = opts.query
    ? '?' + Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')
    : '';
  const doFetch = () => {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (session) headers.authorization = `Bearer ${session.accessToken}`;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    return fetch(`${BASE}${path}${qs}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: (opts.form as any) ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  };
  let res: Response;
  try {
    res = await doFetch();
  } catch {
    // No answer at all: no internet, or the server is down.
    const offline = !deviceIsOnline();
    setConnection(offline ? 'offline' : 'unreachable');
    throw new ApiError(0, translate(uiLocale, offline ? OFFLINE_MESSAGE : UNREACHABLE_MESSAGE));
  }
  if (res.status === 401 && session && !path.startsWith('/auth/login') && (await refresh())) res = await doFetch();
  const text = await res.text();
  if ([502, 503, 504].includes(res.status)) {
    setConnection('unreachable');
    throw new ApiError(503, translate(uiLocale, UNREACHABLE_MESSAGE));
  }
  setConnection('online');
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  if (!res.ok) throw new ApiError(res.status, Array.isArray(data?.message) ? data.message.join('. ') : data?.message ?? `Error ${res.status}`);
  return data as T;
}

export type Purpose = 'avatar' | 'portfolio' | 'request' | 'message' | 'verification' | 'logo' | 'job' | 'voice';

/** Uploads a local file (from the image/document picker). On web the picker gives a File/Blob. */
export async function upload(file: { uri: string; name: string; mimeType: string; file?: Blob }, purpose: Purpose) {
  const form = new FormData();
  if (file.file) form.append('file', file.file as any, file.name);
  else form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as any);
  form.append('purpose', purpose);
  return api<{ key: string; name: string; mime: string; url: string }>('/files', { form });
}

export async function logout() {
  if (session) await fetch(`${BASE}/auth/logout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: session.refreshToken }) }).catch(() => undefined);
  await saveSession(null);
}
