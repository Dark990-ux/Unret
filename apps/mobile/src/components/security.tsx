import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert as RNAlert, Linking, Share, View } from 'react-native';
import { useTheme } from './theme';
import { Alert, Button, Card, Field, Input, Row, Section, Text } from './ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { WEB_ORIGIN } from '@/lib/api-origin';

/** Two-step sign-in with an authenticator app, and the account's passkeys. */
export function SecuritySection() {
  const th = useTheme();
  const { t } = useT();
  const { me, reload } = useAuth() as any;
  const status = useApi<{ enabled: boolean; recoveryCodesLeft: number }>('/auth/mfa');
  const passkeys = useApi<{ id: string; name: string; lastUsedAt: string | null; backedUp: boolean }[]>('/auth/passkeys');
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [step, setStep] = useState<'none' | 'off' | 'regen'>('none');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const on = !!me?.mfaEnabled;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null); setOk(null);
    try { await fn(); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const reset = () => { setStep('none'); setCode(''); setPassword(''); setErr(null); };
  const codesText = (c: string[]) => `UNRET — ${t('Backup codes for two-step sign-in')}\n\n${c.join('\n')}\n\n${t('Each code works once.')}`;

  return (
    <Section title={`🛡️ ${t('Two-step sign-in')}`}>
      <Card>
        <Text variant="small">{t('After your password, we also ask for a code from an authenticator app on your phone. Someone who learns your password still cannot get in. Required for administrators.')}</Text>
        <Text style={{ fontWeight: '600', color: on ? th.brand : th.muted }}>{on ? `✓ ${t('On')}` : t('Off')}</Text>

        {codes && (
          <View style={{ gap: 8, borderWidth: 1, borderColor: th.amber, borderRadius: 12, padding: 12 }}>
            <Text style={{ fontWeight: '600' }}>{t('Save these backup codes somewhere safe')}</Text>
            <Text variant="small">{t('If you lose your phone, each code lets you sign in once. They are shown only now.')}</Text>
            <Text selectable style={{ fontFamily: 'monospace', letterSpacing: 1, lineHeight: 22 }}>{codes.join('\n')}</Text>
            <Row>
              <Button small variant="outline" title={t('Copy')} onPress={() => Clipboard.setStringAsync(codesText(codes))} />
              <Button small variant="outline" title={t('Share')} onPress={() => Share.share({ message: codesText(codes) })} />
              <Button small title={t('I saved them')} onPress={() => { setCodes(null); status.reload(); }} />
            </Row>
          </View>
        )}

        {!on && !setup && <Button variant="outline" title={t('Turn on')} loading={busy} onPress={() => run(async () => { setSetup(await api('/auth/mfa/setup', { body: {} })); setCode(''); })} />}

        {!on && setup && (
          <>
            <Text variant="small">{t('Open an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password...).')}</Text>
            <Button variant="soft" title={t('Add to my authenticator app')} onPress={() => Linking.openURL(setup.otpauthUrl).catch(() => setErr(t('No authenticator app found. Install one, or type the key below into it.')))} />
            <Text variant="small">{t('Or type this key into the app:')}</Text>
            <Text selectable style={{ fontFamily: 'monospace', letterSpacing: 1 }}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</Text>
            <Field label={t('Code from the app')}><Input value={code} onChangeText={(s) => setCode(s.replace(/\D/g, ''))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} style={{ fontSize: 20, letterSpacing: 6, textAlign: 'center' }} /></Field>
            <Row>
              <View style={{ flex: 1 }}><Button title={t('Turn on')} loading={busy} disabled={code.length !== 6} onPress={() => run(async () => { const r = await api<{ recoveryCodes: string[] }>('/auth/mfa/enable', { body: { code } }); setSetup(null); setCode(''); setCodes(r.recoveryCodes); await reload?.(); })} /></View>
              <Button variant="ghost" title={t('Cancel')} onPress={() => { setSetup(null); setErr(null); }} />
            </Row>
          </>
        )}

        {on && !codes && (
          <>
            {status.data && (status.data.recoveryCodesLeft <= 3
              ? <Alert tone="amber">{t('Only {n} backup codes left. Make new ones so you are not locked out if you lose your phone.', { n: status.data.recoveryCodesLeft })}</Alert>
              : <Text variant="small">{t('{n} backup codes left.', { n: status.data.recoveryCodesLeft })}</Text>)}
            {step === 'none' ? (
              <Row>
                <Button small variant="outline" title={t('New backup codes')} onPress={() => { reset(); setStep('regen'); }} />
                <Button small variant="ghost" title={t('Turn off')} onPress={() => { reset(); setStep('off'); }} />
              </Row>
            ) : (
              <>
                {step === 'off' && <Field label={t('Your password')}><Input value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" /></Field>}
                <Field label={t('Code from the app')} hint={t('Or one of your backup codes.')}><Input value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={20} /></Field>
                <Row>
                  <View style={{ flex: 1 }}>
                    <Button variant={step === 'off' ? 'danger' : 'primary'} loading={busy} disabled={!code || (step === 'off' && !password)} title={step === 'off' ? t('Turn off two-step sign-in') : t('Make new codes')} onPress={() => run(async () => {
                      if (step === 'regen') { const r = await api<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', { body: { code } }); setCodes(r.recoveryCodes); }
                      else { await api('/auth/mfa/disable', { body: { password, code } }); await reload?.(); setOk(t('Two-step sign-in is off.')); }
                      reset();
                    })} />
                  </View>
                  <Button variant="ghost" title={t('Cancel')} onPress={reset} />
                </Row>
              </>
            )}
          </>
        )}
        {ok && <Alert tone="green">{ok}</Alert>}
        {err && <Alert>{err}</Alert>}
      </Card>

      <Card>
        <Text style={{ fontWeight: '600' }}>🔑 {t('Passkeys')}</Text>
        <Text variant="small">{t('Sign in with your fingerprint, face or screen lock instead of typing your password. Passkeys cannot be guessed or stolen by fake websites.')}</Text>
        {passkeys.data?.map((p) => (
          <Row key={p.id} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <Text style={{ flex: 1 }}>{p.name}{p.backedUp ? ` · ${t('Synced')}` : ''}</Text>
            <Button small variant="ghost" title={t('Remove')} onPress={() => RNAlert.alert(t('Remove passkey'), t('Remove the passkey “{name}”? You can no longer sign in with it.', { name: p.name }), [
              { text: t('Cancel'), style: 'cancel' },
              { text: t('Remove'), style: 'destructive', onPress: () => run(async () => { await api(`/auth/passkeys/${p.id}`, { method: 'DELETE' }); passkeys.reload(); }) },
            ])} />
          </Row>
        ))}
        <Text variant="small">{t('For now, add and use passkeys on the UNRET website (Settings → Passkeys). Signing in to the app with a passkey is coming.')}</Text>
        <Button small variant="outline" title={t('Open the website')} onPress={() => Linking.openURL(`${WEB_ORIGIN}/settings#passkeys`)} />
      </Card>
    </Section>
  );
}
