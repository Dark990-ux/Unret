import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { useTheme } from './theme';
import { Alert, Button, Card, Field, Input, Row, Text } from './ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

/** Confirm a phone number with a 6-digit SMS code (once, for new accounts). */
export function PhoneVerify({ onDone }: { onDone?: () => void }) {
  const th = useTheme();
  const { t } = useT();
  const { me, reload } = useAuth() as any;
  const [phone, setPhone] = useState<string>(me?.phone ?? '');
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
    try { await api('/auth/phone/verify', { body: { code } }); await reload?.(); onDone?.(); }
    catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card style={{ borderColor: th.sun }}>
      <Text variant="h2">📱 {t('Confirm your phone number')}</Text>
      <Text variant="small">{t('We send you a code by SMS. It keeps fake accounts out of UNRET. Your number is shown only to the people you work with.')}</Text>
      {step === 'phone' ? (
        <>
          <Field label={t('Phone number')}><Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="0712 345 678" /></Field>
          <Button title={t('Send the code')} onPress={send} loading={busy} disabled={phone.replace(/\D/g, '').length < 8} />
        </>
      ) : (
        <>
          <Text variant="small">{t('We sent a 6-digit code to {phone}.', { phone: sentTo })} <Text variant="small" style={{ color: th.brand }} onPress={() => setStep('phone')}>{t('Change number')}</Text></Text>
          {devCode && <Alert tone="amber">{t('Test mode (no SMS provider yet): the code is {code}', { code: devCode })}</Alert>}
          <Field label={t('Code from the SMS')}><Input value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" placeholder="123456" style={{ fontSize: 20, letterSpacing: 6, textAlign: 'center' }} /></Field>
          <Row style={{ alignItems: 'center' }}>
            <View style={{ flex: 1 }}><Button title={t('Confirm')} onPress={verify} loading={busy} disabled={code.length !== 6} /></View>
            <Text variant="small" style={{ color: wait > 0 ? th.muted : th.brand }} onPress={wait > 0 || busy ? undefined : send}>{wait > 0 ? t('Send again in {n} s', { n: wait }) : t('Send again')}</Text>
          </Row>
        </>
      )}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}

/** Confirm the email address through the link we email (once, for new accounts). */
export function EmailVerify() {
  const th = useTheme();
  const { t } = useT();
  const { me, reload } = useAuth() as any;
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState<'send' | 'check' | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (wait <= 0) return; const i = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(i); }, [wait]);
  const send = async () => {
    setBusy('send'); setErr(null); setNote(null);
    try {
      const r = await api<{ sent: boolean; verified?: boolean; resendInSeconds?: number; devLink?: string }>('/auth/email/send', { body: {} });
      if (r.verified) { await reload?.(); return; }
      setWait(r.resendInSeconds ?? 60); setDevLink(r.devLink ?? null); setNote(t('We sent you a new link.'));
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(null); }
  };
  const check = async () => {
    setBusy('check'); setErr(null); setNote(null);
    try { await reload?.(); setNote(t('Not confirmed yet. Open the link in the email, then try again.')); } finally { setBusy(null); }
  };
  return (
    <Card style={{ borderColor: th.sun }}>
      <Text variant="h2">✉️ {t('Confirm your email address')}</Text>
      <Text variant="small">{t('We sent a link to {email}. Open it to confirm the address. Check the spam folder too.', { email: me?.email ?? '' })}</Text>
      {devLink && <Alert tone="amber">{t('Test mode (no email server yet): open this link to confirm.')} <Text variant="small" style={{ color: th.brand }} onPress={() => Linking.openURL(devLink)}>{devLink}</Text></Alert>}
      <Row style={{ alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Button title={t('I opened the link')} onPress={check} loading={busy === 'check'} /></View>
        <Text variant="small" style={{ color: wait > 0 ? th.muted : th.brand }} onPress={wait > 0 || busy ? undefined : send}>{wait > 0 ? t('Send again in {n} s', { n: wait }) : t('Send the link again')}</Text>
      </Row>
      <Text variant="small">{t('Wrong address?')} <Text variant="small" style={{ color: th.brand }} onPress={() => router.push('/settings')}>{t('Change it in Settings')}</Text></Text>
      {note && <Text variant="small">{note}</Text>}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}

/** Shown where an action needs a confirmed email and phone, only for accounts that need it. */
export function PhoneGate() {
  const { me } = useAuth() as any;
  if (!me?.needsPhone && !me?.needsEmail) return null;
  return (
    <>
      {me.needsEmail && <EmailVerify />}
      {me.needsPhone && <PhoneVerify />}
    </>
  );
}
