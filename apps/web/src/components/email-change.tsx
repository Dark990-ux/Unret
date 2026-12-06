'use client';

import { Mail } from 'lucide-react';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input } from './ui-exports';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

/**
 * Settings: the account's email address. Changing it asks for the password and sends a link to the new address;
 * the account keeps the old address until that link is opened.
 */
export function EmailAddressCard() {
  const { t } = useT();
  const { me, reload } = useAuth();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  if (!me) return null;
  const current = me.email && !me.email.endsWith('@unret.invalid') ? me.email : null;

  const submit = async () => {
    setBusy(true); setErr(null); setOk(null); setDevLink(null);
    try {
      const r = await api<{ changed?: boolean; email: string; devLink?: string }>('/auth/email/change', { body: { email, password } });
      setOpen(false); setEmail(''); setPassword('');
      // While waiting, the "waiting for the link" note says it all.
      if (r.changed) setOk(t('Your email address is now {email}.', { email: r.email }));
      setDevLink(r.devLink ?? null);
      await reload();
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const cancel = async () => {
    setBusy(true); setErr(null); setOk(null); setDevLink(null);
    try { await api('/auth/email/change', { method: 'DELETE' }); await reload(); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Card id="email" className="scroll-mt-24 space-y-4 p-5 sm:p-6" data-testid="email-address">
      <h2 className="flex items-center gap-2 font-semibold text-ink dark:text-white"><Mail className="h-4 w-4" />{t('Email address')}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-all text-ink dark:text-white">{current ?? t('No email address yet')}</span>
        {current && (me.emailVerified ? <Badge tone="green">{t('Confirmed')}</Badge> : <Badge tone="amber">{t('Not confirmed')}</Badge>)}
      </div>
      {me.pendingEmail && (
        <Alert tone="blue">
          {t('Waiting for you to open the link we sent to {email}. Until then, your account keeps the address above.', { email: me.pendingEmail })}{' '}
          <button type="button" className="underline" onClick={cancel} disabled={busy}>{t('Cancel the change')}</button>
        </Alert>
      )}
      {ok && <Alert tone="green">{ok}</Alert>}
      {devLink && <Alert tone="amber">{t('Test mode (no email server yet): open this link to confirm.')} <a className="break-all underline" href={devLink}>{devLink}</a></Alert>}
      {open ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label={t('New email address')}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={254} /></Field>
          <Field label={t('Your password')} hint={t('For your safety we ask for it again.')}><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={!email.includes('@') || !password}>{t('Send the confirmation link')}</Button>
            <Button type="button" variant="ghost" onClick={() => { setOpen(false); setErr(null); }}>{t('Cancel')}</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => { setOpen(true); setOk(null); }}>{current ? t('Change email address') : t('Add an email address')}</Button>
      )}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}
