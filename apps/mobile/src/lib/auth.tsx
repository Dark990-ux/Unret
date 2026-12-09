import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useT } from './i18n';
import { api, loadSession, logout as apiLogout, onSessionChange, saveSession } from './api';
import { isConnectionError, onRetry, setConnection } from './connection';
import { secureStorage } from './storage';
import { registerForPush, unregisterPush } from './push';

export interface Me {
  id: string; name: string; email: string | null; phone: string | null; role: 'USER' | 'ADMIN'; countryCode: string; preferredLanguage: string;
  city: string | null; addressText: string | null; mfaEnabled: boolean; avatarUrl?: string | null; createdAt?: string; needsPhone?: boolean; phoneVerifiedAt?: string | null; needsEmail?: boolean; emailVerified?: boolean; pendingEmail?: string | null; country: { currency: string; defaultTimezone: string };
  professional: { id: string; visibility: 'HIDDEN' | 'LIMITED' | 'PUBLIC'; businessName: string | null; accountType: string; companyId: string | null } | null;
}
type Mode = 'customer' | 'professional';
interface AuthCtx {
  me: Me | null; loading: boolean; reload: () => Promise<void>;
  login: (id: string, pw: string, mfa?: string, remember?: boolean) => Promise<{ mfaRequired?: boolean }>;
  register: (body: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>;
  mode: Mode; setMode: (m: Mode) => void;
}
const C = createContext<AuthCtx | null>(null);

/**
 * Language follows the account: after signing in (or opening the site signed in) the account's language is used,
 * and choosing another language anywhere saves it, so emails and notifications come in that language too.
 */
function useAccountLanguage(me: Me | null, setMe: (m: Me) => void) {
  const { locale, setLocale } = useT();
  const applied = useRef<string | null>(null); // the user whose language was applied
  const pending = useRef<string | null>(null); // language being applied (not a choice to save)
  useEffect(() => {
    if (!me) { applied.current = null; return; }
    if (applied.current === me.id) return;
    applied.current = me.id;
    const theirs = me.preferredLanguage;
    if ((theirs === 'ro' || theirs === 'en') && theirs !== locale) { pending.current = theirs; setLocale(theirs); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  useEffect(() => {
    if (pending.current) { if (pending.current === locale) pending.current = null; return; }
    if (!me || applied.current !== me.id || locale === me.preferredLanguage) return;
    setMe({ ...me, preferredLanguage: locale });
    api('/users/me', { method: 'PATCH', body: { preferredLanguage: locale } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, me]);
}


export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  useAccountLanguage(me, setMe);
  const [savedMode, setModeState] = useState<Mode | null>(null);

  const waitingRef = useRef(false);
  const reload = useCallback(async () => {
    const s = await loadSession();
    if (!s) { setMe(null); setLoading(false); return; }
    try {
      setMe(await api<Me>('/auth/me'));
    } catch (e) {
      // No connection: stay signed in and wait (screens show the offline screen) instead of going to sign-in.
      if (isConnectionError(e)) { waitingRef.current = true; return; }
      // A server problem is not a reason to sign out: if the session is still there, wait and try again.
      const status = (e as { status?: number }).status ?? 0;
      if ((await loadSession()) && (status >= 500 || status === 429)) { setConnection('unreachable'); waitingRef.current = true; return; }
      setMe(null);
    }
    waitingRef.current = false;
    setLoading(false);
  }, []);
  useEffect(() => onRetry(() => { if (waitingRef.current) reload(); }), [reload]);

  useEffect(() => {
    const readMode = () => secureStorage.get('unret.mode').then((m) => setModeState(m === 'professional' || m === 'customer' ? m : null));
    readMode();
    reload();
    return onSessionChange(() => { readMode(); reload(); });
  }, [reload]);

  // Register this device for push notifications once signed in.
  useEffect(() => { if (me) registerForPush().catch(() => undefined); }, [me?.id]);

  const login = async (identifier: string, password: string, mfaCode?: string, remember = true) => {
    const r = await api('/auth/login', { body: { identifier, password, mfaCode, remember } });
    if (r.mfaRequired) return { mfaRequired: true };
    setModeState(null); await secureStorage.set('unret.mode', null);
    await saveSession(r);
    return {};
  };
  const register = async (body: Record<string, unknown>) => { await saveSession(await api('/auth/register', { body })); };
  const logout = async () => { await unregisterPush(); await apiLogout(); setMe(null); setModeState(null); await secureStorage.set('unret.mode', null); };
  const setMode = (m: Mode) => { setModeState(m); secureStorage.set('unret.mode', m); };

  return <C.Provider value={{ me, loading, reload, login, register, logout, mode: me?.professional ? savedMode ?? 'professional' : 'customer', setMode }}>{children}</C.Provider>;
}

export function useAuth() {
  const c = useContext(C);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
