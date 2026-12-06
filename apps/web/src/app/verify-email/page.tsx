'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Container } from '@/components/ui-exports';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

/** Opened from the link in the confirmation email. Works signed in or not. */
export default function VerifyEmail() {
  const { t } = useT();
  const { me, reload } = useAuth();
  const [state, setState] = useState<'working' | 'done' | 'failed'>('working');
  const [email, setEmail] = useState('');
  const [changed, setChanged] = useState(false);
  const [err, setErr] = useState('');
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const token = new URLSearchParams(window.location.search).get('token') ?? '';
    if (!token) { setErr(t('This link is no longer valid. Ask for a new one.')); setState('failed'); return; }
    api<{ ok: boolean; email: string; changed?: boolean }>('/auth/email/verify', { body: { token } })
      .then(async (r) => { setEmail(r.email); setChanged(!!r.changed); setState('done'); await reload().catch(() => undefined); })
      .catch((e) => { setErr(t((e as Error).message)); setState('failed'); });
  }, [reload, t]);

  return (
    <Container className="max-w-md py-12">
      <Card className="space-y-4 p-6" data-testid="verify-email">
        <h1 className="text-xl font-semibold text-ink dark:text-white">{t('Confirm your email address')}</h1>
        {state === 'working' && <p className="text-sm text-ink-muted" role="status">{t('Checking the link…')}</p>}
        {state === 'done' && (
          <>
            <Alert tone="green">{changed ? t('Done! Your account now uses {email}. Use it next time you sign in.', { email }) : t('Email confirmed: {email}. Thank you!', { email })}</Alert>
            <Button href={me ? '/dashboard' : '/login'} className="w-full">{me ? t('Continue') : t('Sign in')}</Button>
          </>
        )}
        {state === 'failed' && (
          <>
            <Alert>{err}</Alert>
            <p className="text-sm text-ink-muted">{me ? t('You can ask for a new link below.') : t('Sign in and ask for a new link.')}</p>
            <Button href={me ? '/settings' : '/login'} className="w-full">{me ? t('Ask for a new link') : t('Sign in')}</Button>
          </>
        )}
      </Card>
    </Container>
  );
}
