import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { hero, useTheme } from '@/components/theme';
import { Alert, Button, Field, Input, Row, Screen, Text } from '@/components/ui';
import { SecurityNotice } from '@/components/security-notice';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

export default function Login() {
  const { t } = useT();
  const th = useTheme();
  const { login } = useAuth();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [mfa, setMfa] = useState(false);
  const [backup, setBackup] = useState(false);
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr(null);
    try { const r = await login(id.trim(), pw, mfa ? code : undefined, remember); if (r.mfaRequired) setMfa(true); }
    catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ marginTop: 40, marginBottom: 16, gap: 14 }}>
        <View style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: hero.bg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>U</Text><View style={{ position: 'absolute', top: 8, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: th.sun }} /></View>
        <Text variant="big">{t('Welcome back')}</Text>
        <Text color={th.soft}>{t('The right professional for every job.')}</Text>
      </View>
      {!mfa && <SecurityNotice />}
      {!mfa ? (
        <>
          <Field label={t('Email or phone')}><Input value={id} onChangeText={setId} autoCapitalize="none" autoComplete="username" keyboardType="email-address" accessibilityLabel={t('Email or phone')} /></Field>
          <Field label={t('Password')}><Input value={pw} onChangeText={setPw} secureTextEntry autoComplete="current-password" accessibilityLabel={t('Password')} onSubmitEditing={submit} /></Field>
          <Row style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Text>{t('Keep me signed in')}</Text>
              <Text variant="small">{remember ? t('You stay signed in on this phone and keep getting notifications.') : t('You are signed out after 12 hours.')}</Text>
            </View>
            <Switch value={remember} onValueChange={setRemember} trackColor={{ true: th.brand }} accessibilityLabel={t('Keep me signed in')} />
          </Row>
        </>
      ) : (
        <>
          <Text variant="h2">{t('Two-step sign-in')}</Text>
          {backup ? (
            <Field label={t('Backup code')} hint={t('One of the 10 codes you saved when you turned on two-step sign-in. Each code works once.')}><Input value={code} onChangeText={(s) => setCode(s.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={20} placeholder="ABCDE-FGH23" autoFocus /></Field>
          ) : (
            <Field label={t('Verification code')} hint={t('Enter the 6-digit code from your authenticator app.')}><Input value={code} onChangeText={(s) => setCode(s.replace(/\D/g, ''))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus style={{ fontSize: 20, letterSpacing: 6, textAlign: 'center' }} /></Field>
          )}
        </>
      )}
      {err && <Alert>{err}</Alert>}
      <Button title={mfa ? t('Verify') : t('Sign in')} onPress={submit} loading={busy} disabled={!id || !pw} />
      {!mfa && <Button small variant="ghost" title={t('Forgot password?')} onPress={() => router.push('/forgot')} />}
      {mfa && <Button small variant="ghost" title={backup ? t('Use the code from the app') : t('Lost your phone? Use a backup code')} onPress={() => { setBackup(!backup); setCode(''); setErr(null); }} />}
      <Row style={{ justifyContent: 'center', marginTop: 8 }}>
        <Text variant="small">{t('New to UNRET?')}</Text>
        <Link href="/register"><Text style={{ color: th.brand, fontWeight: '600' }}>{t('Create an account')}</Text></Link>
      </Row>
    </Screen>
  );
}
