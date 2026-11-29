import { getAccessToken } from './api';

const sent = new Map<string, number>();

/**
 * Sends an error to Administration → Errors. Never throws; the same error is sent at most
 * 3 times per page load, so a crash in a loop cannot flood the server.
 */
export function reportError(error: unknown, where?: string, extra?: Record<string, unknown>) {
  try {
    if (typeof window === 'undefined') return;
    const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error)?.slice(0, 500) ?? 'Unknown error');
    const key = `${e.name}:${e.message}`;
    const n = (sent.get(key) ?? 0) + 1;
    sent.set(key, n);
    if (n > 3) return;
    const token = getAccessToken();
    void fetch('/api/v1/errors', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        source: 'web', name: e.name || 'Error', message: (e.message || 'Error').slice(0, 2000), stack: e.stack?.slice(0, 12000),
        where: where ?? window.location.pathname, platform: 'web', device: navigator.userAgent.slice(0, 200),
        release: process.env.NEXT_PUBLIC_APP_VERSION || undefined, extra,
      }),
    }).catch(() => undefined);
  } catch {
    /* reporting must never break the page */
  }
}
