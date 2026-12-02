'use client';

import { useEffect, useState } from 'react';

/**
 * Whether UNRET can be reached: "offline" (no internet on this device), "unreachable" (internet works but the
 * UNRET server doesn't answer) or "online". Requests report here; pages and the banner read it.
 */
export type Connection = 'online' | 'offline' | 'unreachable';

let state: Connection = 'online';
const listeners = new Set<(c: Connection) => void>();

export function getConnection() { return state; }

export function setConnection(c: Connection) {
  if (c === state) return;
  const was = state;
  state = c;
  listeners.forEach((l) => l(c));
  // Back from a failure: everything that failed to load tries again.
  if (c === 'online' && was !== 'online') retryNow();
}

/** Asks every screen that failed to load to try again. */
export function retryNow() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('unret:retry'));
}

export function useConnection() {
  const [c, setC] = useState<Connection>(state);
  useEffect(() => {
    listeners.add(setC);
    setC(state);
    return () => { listeners.delete(setC); };
  }, []);
  return c;
}

/** True for failures caused by the connection (not by what was asked): worth retrying by themselves. */
export const isConnectionError = (e: unknown) => {
  const s = (e as { status?: number } | null)?.status;
  return s === 0 || s === 502 || s === 503 || s === 504;
};

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => setConnection('offline'));
  // The device says it's back: check with a real request before saying so.
  window.addEventListener('online', () => { void probe(); });
  if (!navigator.onLine) state = 'offline';
}

/** A tiny request to see whether UNRET answers again. */
export async function probe(): Promise<boolean> {
  try {
    const r = await fetch('/api/v1/health', { cache: 'no-store' });
    if (r.ok) { setConnection('online'); return true; }
    setConnection('unreachable');
  } catch {
    setConnection(navigator.onLine ? 'unreachable' : 'offline');
  }
  return false;
}
