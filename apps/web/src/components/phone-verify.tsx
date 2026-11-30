'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input } from './ui-exports';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

/**
 * Confirm a phone number with a 6-digit SMS code. New accounts do this once, before posting a request or
 * offering services. (Without an SMS provider, in development, the code is shown on screen.)
 */
export function PhoneVerify({ onDone, compact }: { onDone?: () => void; compact?: boolean }) {
  const { t } = useT();
  const { me, reload } = useAuth();
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (wait <= 0) return; const i = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(i); }, [wait]);

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ phone: string; resendInSeconds: number; devCode?: string }>('/auth/phone/send', { body: { phone } });
      setSentTo(r.phone); setDevCode(r.devCode ?? null); setWait(r.resendInSeconds); setStep('code'); setCode('');
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setErr(null);
    try { await api('/auth/phone/verify', { body: { code } }); await reload(); onDone?.(); }
    catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Card className={compact ? 'space-y-3 border-amber-300 p-4 dark:border-amber-800' : 'space-y-4 p-6'} data-testid="phone-verify">
      <div>
        <h2 className="font-semibold text-ink dark:text-white">📱 {t('Confirm your phone number')}</h2>
        <p className="text-sm text-ink-muted">{t('We send you a code by SMS. It keeps fake accounts out of UNRET. Your number is shown only to the people you work with.')}</p>
      </div>
      {step === 'phone' ? (
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="space-y-3">
          <Field label={t('Phone number')}><Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" required /></Field>
          <Button type="submit" loading={busy} disabled={phone.replace(/\D/g, '').length < 8}>{t('Send the code')}</Button>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="space-y-3">
          <p className="text-sm text-ink-soft dark:text-white/70">{t('We sent a 6-digit code to {phone}.', { phone: sentTo })} <button type="button" className="text-brand-700 underline dark:text-brand-300" onClick={() => setStep('phone')}>{t('Change number')}</button></p>
          {devCode && <Alert tone="amber">{t('Test mode (no SMS provider yet): the code is {code}', { code: devCode })}</Alert>}
          <Field label={t('Code from the SMS')}><div className="max-w-[11rem]"><Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className="text-center text-lg tracking-[0.3em]" autoFocus /></div></Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={busy} disabled={code.length !== 6}>{t('Confirm')}</Button>
            <button type="button" disabled={wait > 0 || busy} onClick={send} className="text-sm text-brand-700 disabled:text-ink-muted dark:text-brand-300">{wait > 0 ? t('Send again in {n} s', { n: wait }) : t('Send again')}</button>
          </div>
        </form>
      )}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}

/** Shown where an action needs a confirmed phone (request form, booking, offers) — only for accounts that need it. */
export function PhoneGate({ children }: { children?: React.ReactNode }) {
  const { me } = useAuth();
  if (!me?.needsPhone) return <>{children}</>;
  return <PhoneVerify compact />;
}
