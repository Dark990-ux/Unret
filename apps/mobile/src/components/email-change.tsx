import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useTheme } from './theme';
import { Alert, Button, Card, Field, Input, Row, Section, Text } from './ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

/** Settings: the account's email address. A change is confirmed by a link sent to the new address. */
export function EmailAddressSection() {
  const th = useTheme();
  const { t } = useT();
  const { me, reload } = useAuth() as any;
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  if (!me) return null;
  const current: string | null = me.email && !me.email.endsWith('@unret.invalid') ? me.email : null;

  const submit = async () => {
    setBusy(true); setErr(null); setOk(null); setDevLink(null);
    try {
      const r = await api<{ changed?: boolean; email: string; devLink?: string }>('/auth/email/change', { body: { email: email.trim(), password } });
      setOpen(false); setEmail(''); setPassword('');
      // While waiting, the "waiting for the link" note says it all.
      if (r.changed) setOk(t('Your email address is now {email}.', { email: r.email }));
      setDevLink(r.devLink ?? null);
      await reload?.();
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const cancel = async () => {
    setBusy(true); setErr(null); setOk(null); setDevLink(null);
    try { await api('/auth/email/change', { method: 'DELETE' }); await reload?.(); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Section title={`✉️ ${t('Email address')}`}>
      <Card>
        <Text style={{ fontWeight: '600' }}>{current ?? t('No email address yet')}</Text>
        {current && <Text variant="small" color={me.emailVerified ? th.brand : th.amber}>{me.emailVerified ? `✓ ${t('Confirmed')}` : t('Not confirmed')}</Text>}
        {me.pendingEmail && (
          <Alert tone="blue">
            {t('Waiting for you to open the link we sent to {email}. Until then, your account keeps the address above.', { email: me.pendingEmail })}{' '}
            <Text variant="small" style={{ color: th.brand, textDecorationLine: 'underline' }} onPress={busy ? undefined : cancel}>{t('Cancel the change')}</Text>
          </Alert>
        )}
        {ok && <Alert tone="green">{ok}</Alert>}
        {devLink && <Alert tone="amber">{t('Test mode (no email server yet): open this link to confirm.')} <Text variant="small" style={{ color: th.brand }} onPress={() => Linking.openURL(devLink)}>{devLink}</Text></Alert>}
        {open ? (
          <>
            <Field label={t('New email address')}><Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" /></Field>
            <Field label={t('Your password')} hint={t('For your safety we ask for it again.')}><Input value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" /></Field>
            <Row>
              <View style={{ flex: 1 }}><Button title={t('Send the confirmation link')} onPress={submit} loading={busy} disabled={!email.includes('@') || !password} /></View>
              <Button variant="ghost" title={t('Cancel')} onPress={() => { setOpen(false); setErr(null); }} />
            </Row>
          </>
        ) : (
          <Button variant="outline" title={current ? t('Change email address') : t('Add an email address')} onPress={() => { setOpen(true); setOk(null); }} />
        )}
        {err && <Alert>{err}</Alert>}
      </Card>
    </Section>
  );
}
