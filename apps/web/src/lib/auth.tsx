'use client';

import { isConnectionError, setConnection } from './connection';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useT } from './i18n';
import { api, hasSavedSession, logout as apiLogout, saveSession } from './api';

export interface Me {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: 'USER' | 'ADMIN';
  countryCode: string;
  preferredLanguage: string;
  avatarKey: string | null;
  avatarUrl?: string | null;
  createdAt?: string;
  city: string | null;
  addressText: string | null;
  mfaEnabled: boolean;
  /** Must confirm a phone number before posting requests or offering services. */
  needsPhone?: boolean;
  phoneVerifiedAt?: string | null;
  /** Must confirm the email address (link sent by email) before posting requests or offering services. */
  needsEmail?: boolean;
  emailVerified?: boolean;
  /** A new address waiting for its confirmation link to be opened. */
  pendingEmail?: string | null;
  country: { currency: string; defaultTimezone: string };
  professional: { id: string; visibility: 'HIDDEN' | 'LIMITED' | 'PUBLIC'; businessName: string | null; accountType: string; companyId: string | null } | null;
}

interface AuthCtx {
  me: Me | null;
  loading: boolean;
  reload: () => Promise<void>;
  login: (identifier: string, password: string, mfaCode?: string, remember?: boolean) => Promise<{ mfaRequired?: boolean; professional?: boolean }>;
  /** Sign in with a passkey. `autofill`: offered in the email field's suggestions instead of a pop-up. */
  loginWithPasskey: (opts?: { autofill?: boolean; remember?: boolean }) => Promise<{ professional?: boolean }>;
  logout: () => Promise<void>;
  mode: 'customer' | 'professional';
  setMode: (m: 'customer' | 'professional') => void;
}

const Ctx = createContext<AuthCtx | null>(null);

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
  const [savedMode, setModeState] = useState<'customer' | 'professional' | null>(null);

  const waitingRef = useRef(false);
  const reload = useCallback(async () => {
    if (!hasSavedSession()) {
      setMe(null);
      setLoading(false);
      return;
    }
    try {
      setMe(await api<Me>('/auth/me'));
    } catch (e) {
      // No connection: stay signed in and keep waiting (pages show the offline screen), instead of sending the
      // person to the login page. It loads again when the connection is back.
      if (isConnectionError(e)) { waitingRef.current = true; return; }
      // A server problem is not a reason to sign out: if the session is still there, wait and try again.
      const status = (e as { status?: number }).status ?? 0;
      if (hasSavedSession() && (status >= 500 || status === 429)) { setConnection('unreachable'); waitingRef.current = true; return; }
      setMe(null);
    }
    waitingRef.current = false;
    setLoading(false);
  }, []);
  useEffect(() => {
    const onRetry = () => { if (waitingRef.current) reload(); };
    window.addEventListener('unret:retry', onRetry);
    return () => window.removeEventListener('unret:retry', onRetry);
  }, [reload]);

  useEffect(() => {
    try {
      const m = localStorage.getItem('unret.mode');
      if (m === 'professional' || m === 'customer') setModeState(m);
    } catch {
      /* ignore */
    }
    reload();
    const onSession = () => reload();
    window.addEventListener('unret:session', onSession);
    return () => window.removeEventListener('unret:session', onSession);
  }, [reload]);

  const login = async (identifier: string, password: string, mfaCode?: string, remember = true) => {
    const res = await api<{ accessToken?: string; mfaRequired?: boolean }>('/auth/login', { body: { identifier, password, mfaCode, remember } });
    if (res.mfaRequired) return { mfaRequired: true };
    return signedIn(res.accessToken!);
  };

  const signedIn = async (accessToken: string) => {
    saveSession({ accessToken });
    clearMode();
    const u = await api<Me>('/auth/me');
    setMe(u);
    return { professional: !!u.professional };
  };

  const loginWithPasskey = async (opts: { autofill?: boolean; remember?: boolean } = {}) => {
    const { startAuthentication } = await import('@simplewebauthn/browser');
    const { ticket, options } = await api<{ ticket: string; options: any }>('/auth/passkeys/login/options', { body: {} });
    const response = await startAuthentication({ optionsJSON: options, useBrowserAutofill: !!opts.autofill });
    const res = await api<{ accessToken: string }>('/auth/passkeys/login', { body: { ticket, response, remember: opts.remember ?? true } });
    return signedIn(res.accessToken);
  };

  const logout = async () => {
    await apiLogout();
    setMe(null);
    clearMode();
  };

  // A new sign-in starts from the account's default view (professional for professionals).
  const clearMode = () => {
    setModeState(null);
    try {
      localStorage.removeItem('unret.mode');
    } catch {
      /* ignore */
    }
  };

  const setMode = (m: 'customer' | 'professional') => {
    setModeState(m);
    try {
      localStorage.setItem('unret.mode', m);
    } catch {
      /* ignore */
    }
  };

  return <Ctx.Provider value={{ me, loading, reload, login, loginWithPasskey, logout, mode: me?.professional ? savedMode ?? 'professional' : 'customer', setMode }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
