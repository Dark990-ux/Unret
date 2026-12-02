import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { API_ORIGIN } from './api-origin';

/**
 * Whether UNRET can be reached: "offline" (no internet on the phone), "unreachable" (internet works but the
 * UNRET server doesn't answer) or "online". Requests report here; screens and the banner read it.
 */
export type Connection = 'online' | 'offline' | 'unreachable';

let state: Connection = 'online';
const listeners = new Set<(c: Connection) => void>();
const retryListeners = new Set<() => void>();
let deviceOnline = true;

export const getConnection = () => state;
/** The phone's (or browser's) own idea of whether it has internet. */
export const deviceIsOnline = () => deviceOnline && !(typeof navigator !== 'undefined' && (navigator as { onLine?: boolean }).onLine === false);

export function setConnection(c: Connection) {
  if (c === state) return;
  const was = state;
  state = c;
  listeners.forEach((l) => l(c));
  if (c === 'online' && was !== 'online') retryNow();
}

/** Asks every screen that failed to load to try again. */
export function retryNow() { retryListeners.forEach((l) => l()); }
export function onRetry(l: () => void) { retryListeners.add(l); return () => { retryListeners.delete(l); }; }

export function useConnection() {
  const [c, setC] = useState<Connection>(state);
  useEffect(() => { listeners.add(setC); setC(state); return () => { listeners.delete(setC); }; }, []);
  return c;
}

export const isConnectionError = (e: unknown) => {
  const s = (e as { status?: number } | null)?.status;
  return s === 0 || s === 502 || s === 503 || s === 504;
};

/** A tiny request to see whether UNRET answers again. */
export async function probe(): Promise<boolean> {
  try {
    const r = await fetch(`${API_ORIGIN}/api/v1/health`, { cache: 'no-store' } as RequestInit);
    if (r.ok) { setConnection('online'); return true; }
    setConnection('unreachable');
  } catch {
    setConnection(deviceIsOnline() ? 'unreachable' : 'offline');
  }
  return false;
}

// Checks "is the internet reachable" against UNRET itself, not the library's default (a Google address), so
// nothing about the person's connection goes to a third party.
NetInfo.configure({
  reachabilityUrl: `${API_ORIGIN}/api/v1/health`,
  reachabilityTest: async (r) => r.status === 200,
  reachabilityShortTimeout: 5000,
  reachabilityLongTimeout: 60000,
  shouldFetchWiFiSSID: false,
});

// The phone's own network status: losing it shows "offline" at once; getting it back checks UNRET for real.
NetInfo.addEventListener((s) => {
  // isInternetReachable now means "UNRET answers", so only a lost network counts as offline here.
  const online = s.isConnected !== false;
  const was = deviceOnline;
  deviceOnline = online;
  if (!online) setConnection('offline');
  else if (!was) void probe();
});
