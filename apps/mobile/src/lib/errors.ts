import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { API_ORIGIN, getAccessToken } from './api';

/** The screen the person is on (updated by the root layout), sent with each error. */
let currentScreen: string | null = null;
export const setCurrentScreen = (s: string | null) => { currentScreen = s; };

const sent = new Map<string, number>();

/**
 * Sends a crash or unexpected error to Administration → Errors. Never throws;
 * the same error is sent at most 3 times per app session.
 */
export function reportError(error: unknown, extra?: Record<string, unknown>) {
  try {
    const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : String(error));
    const key = `${e.name}:${e.message}`;
    const n = (sent.get(key) ?? 0) + 1;
    sent.set(key, n);
    if (n > 3) return;
    const token = getAccessToken();
    const device = Platform.OS === 'web'
      ? (globalThis as any).navigator?.userAgent?.slice(0, 200)
      : [Constants.deviceName, `${Platform.OS} ${Platform.Version}`].filter(Boolean).join(' · ');
    void fetch(`${API_ORIGIN}/api/v1/errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        source: 'app', name: e.name || 'Error', message: (e.message || 'Error').slice(0, 2000), stack: e.stack?.slice(0, 12000),
        where: currentScreen ?? undefined, platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
        device, release: Constants.expoConfig?.version, extra,
      }),
    }).catch(() => undefined);
  } catch {
    /* reporting must never crash the app */
  }
}

let installed = false;
/** Catches errors nothing else caught: on phones through React Native's global handler, on the web through window events. */
export function installErrorReporting() {
  if (installed) return;
  installed = true;
  const g = globalThis as any;
  if (Platform.OS === 'web' && typeof g.addEventListener === 'function') {
    g.addEventListener('error', (ev: any) => { if (ev?.error || !/^Script error/.test(ev?.message ?? '')) reportError(ev?.error ?? ev?.message); });
    g.addEventListener('unhandledrejection', (ev: any) => reportError(ev?.reason, { kind: 'unhandledrejection' }));
  } else if (g.ErrorUtils?.setGlobalHandler) {
    const previous = g.ErrorUtils.getGlobalHandler?.();
    g.ErrorUtils.setGlobalHandler((err: Error, isFatal?: boolean) => {
      reportError(err, { fatal: !!isFatal });
      previous?.(err, isFatal);
    });
  }
}
