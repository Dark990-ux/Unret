import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useTheme } from '@/components/theme';
import { Alert, Button, Field, Input, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

const MOODS = [
  { id: 'good', face: '😊', label: 'I like it' },
  { id: 'ok', face: '😐', label: 'It’s okay' },
  { id: 'bad', face: '😟', label: 'Something is wrong' },
] as const;

/** "Send feedback" during the beta: how it feels and what to fix, in two taps. */
export default function Feedback() {
  const { t } = useT();
  const th = useTheme();
  const { me } = useAuth();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [mood, setMood] = useState<(typeof MOODS)[number]['id'] | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (!mood) { setErr(t('Choose how it feels first.')); return; }
    if (message.trim().length < 3) { setErr(t('What happened, or what would make it better?')); return; }
    setBusy(true); setErr(null);
    try {
      await api('/support/feedback', { body: { mood, message, pageUrl: from ? `app:${from}` : 'app', platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web', ...(me ? {} : email ? { email } : {}) } });
      setSent(true);
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };

  if (sent) return (
    <Screen>
      <Text variant="title">{t('Thank you!')}</Text>
      <Text color={th.soft}>{t('We read every message. It helps us fix things before everyone can use UNRET.')}</Text>
      <Button title={t('Close')} onPress={() => router.back()} />
    </Screen>
  );
  return (
    <Screen>
      <Text variant="title">{t('How is UNRET working for you?')}</Text>
      <Text variant="label" accessibilityRole="header">{t('How does it feel?')}</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
        {MOODS.map((m) => {
          const on = mood === m.id;
          return (
            <Pressable key={m.id} onPress={() => setMood(m.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={t(m.label)}
              style={{ flex: 1, alignItems: 'center', gap: 4, padding: 12, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? th.brand : th.line, backgroundColor: on ? th.brandSoft : th.card }}>
              <Text style={{ fontSize: 26 }}>{m.face}</Text>
              <Text variant="small" style={{ textAlign: 'center', fontWeight: on ? '700' : '500' }}>{t(m.label)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field label={t('What happened, or what would make it better?')} required>
        <Input multiline value={message} onChangeText={setMessage} maxLength={2000} placeholder={t('For example: I could not find where to change the appointment time.')} style={{ minHeight: 110, textAlignVertical: 'top' }} />
      </Field>
      {!me && <Field label={t('Your email, if you want a reply (optional)')}><Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" /></Field>}
      <Text variant="small" color={th.muted}>{t('We also save the page you are on, so we can find the problem. Never write passwords here.')}</Text>
      {err && <Alert>{err}</Alert>}
      <Button title={t('Send feedback')} onPress={send} loading={busy} />
    </Screen>
  );
}
