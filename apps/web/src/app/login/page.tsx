'use client';

import { SecurityNotice } from '@/components/security-notice';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fingerprint } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input, PageLoader } from '@/components/ui';
import { Logo } from '@/components/shell';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

/** Cancelling the passkey pop-up (or the browser stopping the autofill offer) is not an error worth showing. */
const cancelled = (e: unknown) => /NotAllowedError|AbortError|cancel/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`);

function Login() {
  const { t } = useT();
  const { login, loginWithPasskey } = useAuth();
  const router = useRouter();
  const nextParam = useSearchParams().get('next');
  const next = nextParam || '/dashboard';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfa, setMfa] = useState(false);
  const [backup, setBackup] = useState(false);
  const [remember, setRemember] = useState(true);
  const [passkeys, setPasskeys] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'password' | 'passkey' | null>(null);

  const go = (r: { professional?: boolean }) => router.push(nextParam?.startsWith('/') ? nextParam : r.professional ? '/pro' : '/dashboard');

  // Browsers with passkeys: offer them in the email field's suggestions, and show the passkey button.
  useEffect(() => {
    let alive = true;
    (async () => {
      const { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill } = await import('@simplewebauthn/browser');
      if (!alive || !browserSupportsWebAuthn()) return;
      setPasskeys(true);
      if (await browserSupportsWebAuthnAutofill()) {
        // Offered quietly in the email field: if the browser can't do it, say nothing (the passkey button still reports problems).
        loginWithPasskey({ autofill: true }).then((r) => alive && go(r)).catch(() => { /* not supported here, or nothing chosen */ });
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('password');
    setErr(null);
    try {
      const r = await login(identifier, password, mfa ? mfaCode : undefined, remember);
      if (r.mfaRequired) setMfa(true);
      else go(r);
    } catch (x) {
      setErr(t((x as Error).message));
    } finally {
      setBusy(null);
    }
  };

  const withPasskey = async () => {
    setBusy('passkey');
    setErr(null);
    try { go(await loginWithPasskey({ remember })); }
    catch (x) { if (!cancelled(x)) setErr(t((x as Error).message)); }
    finally { setBusy(null); }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="p-6 sm:p-8">
        <Logo />
        <h1 className="mt-6 text-2xl font-semibold text-ink dark:text-white">{mfa ? t('Two-step sign-in') : t('Welcome back')}</h1>
        {!mfa && <SecurityNotice className="mt-5" />}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {!mfa ? (
            <>
              <Field label={t('Email or phone')}><Input autoComplete="username webauthn" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required /></Field>
              <Field label={t('Password')}><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
              <div className="-mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                <label className="flex cursor-pointer items-center gap-2 text-ink-soft dark:text-white/80">
                  <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  {t('Keep me signed in')}
                </label>
                <Link href="/forgot-password" className="text-brand-700 hover:underline">{t('Forgot password?')}</Link>
              </div>
              {!remember && <p className="-mt-2 text-xs text-ink-muted">{t('On a shared computer: you are signed out when you close the browser.')}</p>}
            </>
          ) : backup ? (
            <Field label={t('Backup code')} hint={t('One of the 10 codes you saved when you turned on two-step sign-in. Each code works once.')}>
              <Input autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.toUpperCase())} placeholder="ABCDE-FGH23" required autoFocus className="font-mono tracking-wider" />
            </Field>
          ) : (
            <Field label={t('Verification code')} hint={t('Enter the 6-digit code from your authenticator app.')}>
              <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))} required autoFocus className="text-center text-lg tracking-[0.3em]" />
            </Field>
          )}
          {err && <Alert>{err}</Alert>}
          <Button type="submit" className="w-full" size="lg" loading={busy === 'password'}>{mfa ? t('Verify') : t('Sign in')}</Button>
          {mfa && (
            <button type="button" className="w-full text-center text-sm text-brand-700 hover:underline dark:text-brand-300" onClick={() => { setBackup(!backup); setMfaCode(''); setErr(null); }}>
              {backup ? t('Use the code from the app') : t('Lost your phone? Use a backup code')}
            </button>
          )}
        </form>
        {!mfa && passkeys && (
          <>
            <div className="my-5 flex items-center gap-3 text-xs text-ink-muted"><span className="h-px flex-1 bg-surface-line dark:bg-white/10" />{t('or')}<span className="h-px flex-1 bg-surface-line dark:bg-white/10" /></div>
            <Button type="button" variant="outline" className="!h-auto min-h-12 w-full !whitespace-normal !px-4 py-2.5 text-center" size="lg" loading={busy === 'passkey'} onClick={withPasskey}>
              <Fingerprint className="h-5 w-5" aria-hidden />{t('Sign in with a passkey')}
            </Button>
            <p className="mt-2 text-center text-xs text-ink-muted">{t('Use your fingerprint, face or screen lock. Add a passkey in Settings after you sign in.')}</p>
          </>
        )}
        <p className="mt-6 text-center text-sm text-ink-muted">
          {t('New to UNRET?')} <Link href={`/register?next=${encodeURIComponent(next)}`} className="font-medium text-brand-700 hover:underline">{t('Create an account')}</Link>
        </p>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<PageLoader />}><Login /></Suspense>;
}
