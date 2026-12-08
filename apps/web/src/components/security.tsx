'use client';

import { Copy, Download, Fingerprint, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input } from './ui-exports';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

const cancelled = (e: unknown) => /NotAllowedError|AbortError/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`);

/** The 10 one-time backup codes, shown once, with copy and download. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const text = `UNRET — ${t('Backup codes for two-step sign-in')}\n${new Date().toISOString().slice(0, 10)}\n\n${codes.join('\n')}\n\n${t('Each code works once.')}`;
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'unret-backup-codes.txt';
    a.click();
  };
  return (
    <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30" data-testid="recovery-codes">
      <p className="text-sm font-medium text-ink dark:text-white">{t('Save these backup codes somewhere safe')}</p>
      <p className="text-sm text-ink-soft dark:text-white/70">{t('If you lose your phone, each code lets you sign in once. They are shown only now.')}</p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-sm tracking-wider text-ink dark:text-white">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={async () => { await navigator.clipboard?.writeText(text).catch(() => undefined); setCopied(true); }}><Copy className="h-4 w-4" />{copied ? t('Copied') : t('Copy')}</Button>
        <Button size="sm" variant="outline" onClick={download}><Download className="h-4 w-4" />{t('Download')}</Button>
        <Button size="sm" onClick={onDone}>{t('I saved them')}</Button>
      </div>
    </div>
  );
}

/** Two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password...). */
export function TwoFactorCard() {
  const { t } = useT();
  const { me, reload } = useAuth();
  const status = useApi<{ enabled: boolean; recoveryCodesLeft: number }>('/auth/mfa');
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [step, setStep] = useState<'none' | 'off' | 'regen'>('none');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const on = me?.mfaEnabled;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null); setOk(null);
    try { await fn(); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const reset = () => { setStep('none'); setCode(''); setPassword(''); setErr(null); };

  return (
    <Card id="two-step" className="scroll-mt-24 space-y-4 p-5 sm:p-6" data-testid="two-step">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-ink dark:text-white"><ShieldCheck className="h-4 w-4" />{t('Two-step sign-in')}</h2>
        {on ? <Badge tone="green">{t('On')}</Badge> : <Badge>{t('Off')}</Badge>}
      </div>
      <p className="text-sm text-ink-muted">{t('After your password, we also ask for a code from an authenticator app on your phone. Someone who learns your password still cannot get in. Required for administrators.')}</p>

      {codes && <RecoveryCodes codes={codes} onDone={() => { setCodes(null); status.reload(); }} />}

      {!on && !setup && (
        <Button variant="outline" loading={busy} onClick={() => run(async () => { setSetup(await api('/auth/mfa/setup', { body: {} })); setCode(''); })}>{t('Turn on')}</Button>
      )}

      {!on && setup && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api<{ recoveryCodes: string[] }>('/auth/mfa/enable', { body: { code } }); setSetup(null); setCode(''); setCodes(r.recoveryCodes); await reload(); }); }}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-soft dark:text-white/70">
            <li>{t('Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password...).')}</li>
            <li>{t('Scan this QR code with it.')}</li>
            <li>{t('Type the 6-digit code it shows.')}</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qrDataUrl} alt={t('QR code for your authenticator app')} width={180} height={180} className="rounded-lg border border-surface-line bg-white p-1" />
          <details className="text-sm">
            <summary className="cursor-pointer text-brand-700 dark:text-brand-300">{t('Cannot scan? Type this key instead')}</summary>
            <code className="mt-2 block break-all rounded-lg bg-surface-sunk p-3 font-mono tracking-wider dark:bg-white/5">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
          </details>
          <Field label={t('Code from the app')}>
            <div className="max-w-[11rem]"><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" className="text-center text-lg tracking-[0.3em]" /></div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={code.length !== 6}>{t('Turn on')}</Button>
            <Button type="button" variant="ghost" onClick={() => { setSetup(null); setErr(null); }}>{t('Cancel')}</Button>
          </div>
        </form>
      )}

      {on && !codes && (
        <>
          {status.data && (
            status.data.recoveryCodesLeft <= 3
              ? <Alert tone="amber">{t('Only {n} backup codes left. Make new ones so you are not locked out if you lose your phone.', { n: status.data.recoveryCodesLeft })}</Alert>
              : <p className="text-sm text-ink-soft dark:text-white/70">{t('{n} backup codes left.', { n: status.data.recoveryCodesLeft })}</p>
          )}
          {step === 'none' ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { reset(); setStep('regen'); }}>{t('New backup codes')}</Button>
              <Button variant="ghost" onClick={() => { reset(); setStep('off'); }}>{t('Turn off')}</Button>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                if (step === 'regen') { const r = await api<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', { body: { code } }); setCodes(r.recoveryCodes); }
                else { await api('/auth/mfa/disable', { body: { password, code } }); await reload(); setOk(t('Two-step sign-in is off.')); }
                reset();
              });
            }}>
              {step === 'off' && <Field label={t('Your password')}><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>}
              <Field label={t('Code from the app')} hint={t('Or one of your backup codes.')}>
                <div className="max-w-[14rem]"><Input autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} required /></div>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant={step === 'off' ? 'danger' : 'primary'} loading={busy}>{step === 'off' ? t('Turn off two-step sign-in') : t('Make new codes')}</Button>
                <Button type="button" variant="ghost" onClick={reset}>{t('Cancel')}</Button>
              </div>
            </form>
          )}
        </>
      )}
      {ok && <Alert tone="green">{ok}</Alert>}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}

interface Passkey { id: string; name: string; createdAt: string; lastUsedAt: string | null; backedUp: boolean }

/** A name the person recognises later ("Chrome on Windows"). */
function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' · ') || 'Passkey';
}

/** Passkeys: sign in with the fingerprint, face or screen lock instead of the password. */
export function PasskeysCard() {
  const { t, intl } = useT();
  const { me } = useAuth();
  const list = useApi<Passkey[]>('/auth/passkeys');
  const [supported, setSupported] = useState(true);
  const [adding, setAdding] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  useEffect(() => { import('@simplewebauthn/browser').then((m) => setSupported(m.browserSupportsWebAuthn())); }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null); setOk(null);
    try { await fn(); } catch (e) {
      const x = e as Error;
      if (x.name === 'InvalidStateError') setErr(t('This device already has a UNRET passkey.'));
      else if (!cancelled(x)) setErr(t(x.message));
    } finally { setBusy(false); }
  };

  const add = () => run(async () => {
    const { startRegistration } = await import('@simplewebauthn/browser');
    const { ticket, options } = await api<{ ticket: string; options: any }>('/auth/passkeys/options', { body: { password, ...(me?.mfaEnabled ? { code } : {}) } });
    const response = await startRegistration({ optionsJSON: options });
    await api('/auth/passkeys', { body: { ticket, response, name: deviceName() } });
    setAdding(false); setPassword(''); setCode('');
    setOk(t('Passkey saved. Next time, tap “Sign in with a passkey”.'));
    list.reload();
  });

  return (
    <Card id="passkeys" className="scroll-mt-24 space-y-4 p-5 sm:p-6" data-testid="passkeys">
      <h2 className="flex items-center gap-2 font-semibold text-ink dark:text-white"><Fingerprint className="h-4 w-4" />{t('Passkeys')}</h2>
      <p className="text-sm text-ink-muted">{t('Sign in with your fingerprint, face or screen lock instead of typing your password. Passkeys cannot be guessed or stolen by fake websites.')}</p>
      {!supported && <Alert tone="amber">{t('This browser cannot use passkeys. Try an up-to-date Chrome, Safari, Edge or Firefox.')}</Alert>}

      {!!list.data?.length && (
        <ul className="divide-y divide-surface-line rounded-xl border border-surface-line dark:divide-white/10 dark:border-white/10">
          {list.data.map((p) => (
            <li key={p.id} className="flex items-start gap-3 p-3">
              <Fingerprint className="mt-0.5 h-5 w-5 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden />
              <div className="min-w-0 flex-1">
                {renaming?.id === p.id ? (
                  <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api(`/auth/passkeys/${p.id}`, { method: 'PATCH', body: { name: renaming.name } }); setRenaming(null); list.reload(); }); }}>
                    <div className="min-w-0 flex-1"><Input value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ id: p.id, name: e.target.value })} aria-label={t('Passkey name')} autoFocus /></div>
                    <Button size="sm" type="submit" loading={busy}>{t('Save')}</Button>
                  </form>
                ) : (
                  <>
                    <p className="break-words font-medium text-ink dark:text-white">{p.name} {p.backedUp && <Badge tone="blue" className="ml-1">{t('Synced')}</Badge>}</p>
                    <p className="text-xs text-ink-muted">{t('Added {date}', { date: dateTime(p.createdAt, intl) })} · {p.lastUsedAt ? t('Last used {date}', { date: dateTime(p.lastUsedAt, intl) }) : t('Not used yet')}</p>
                  </>
                )}
              </div>
              {renaming?.id !== p.id && (
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" aria-label={t('Rename {name}', { name: p.name })} title={t('Rename')} onClick={() => setRenaming({ id: p.id, name: p.name })}><Pencil className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" aria-label={t('Remove {name}', { name: p.name })} title={t('Remove')} onClick={() => { if (confirm(t('Remove the passkey “{name}”? You can no longer sign in with it.', { name: p.name }))) run(async () => { await api(`/auth/passkeys/${p.id}`, { method: 'DELETE' }); list.reload(); }); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {supported && (adding ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Field label={t('Your password')} hint={t('For your safety we ask for it again.')}><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          {me?.mfaEnabled && (
            <Field label={t('Code from the app')} hint={t('Or one of your backup codes.')}>
              <div className="max-w-[14rem]"><Input autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} required /></div>
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={!password}><Fingerprint className="h-4 w-4" />{t('Create a passkey')}</Button>
            <Button type="button" variant="ghost" onClick={() => { setAdding(false); setErr(null); }}>{t('Cancel')}</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => { setAdding(true); setOk(null); }}><Fingerprint className="h-4 w-4" />{t('Add a passkey')}</Button>
      ))}
      {ok && <Alert tone="green">{ok}</Alert>}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}
