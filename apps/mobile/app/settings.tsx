import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import { CitySelect, useUploader } from '@/components/domain';
import { useTheme } from '@/components/theme';
import { Alert, Avatar, Button, Card, Field, Input, Loader, Row, Screen, Section, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { AddressBook } from '@/components/addresses';
import { PhoneGate } from '@/components/phone-verify';
import { EmailAddressSection } from '@/components/email-change';
import { SecuritySection } from '@/components/security';
import { useT } from '@/lib/i18n';
import type { SettingsSection } from '@/lib/account';
import { WEB_ORIGIN } from '@/lib/api-origin';

const LABELS: Record<string, string> = {
  NEW_MATCHING_REQUEST: 'New matching request', NEW_OFFER: 'New offer', NEW_MESSAGE: 'New message', APPOINTMENT_APPROACHING: 'Appointment reminder',
  JOB_STATUS_CHANGED: 'Job updates', PRO_ON_THE_WAY: 'Professional on the way', REBOOK_REMINDER: 'Book again reminders', OFFERS_WAITING: 'Offers waiting for you', REVIEW_REMINDER: 'Review reminders', DRAFT_REMINDER: 'Unfinished requests', REQUESTS_DIGEST: 'Morning summary of new requests', PROFILE_REMINDER: 'Profile tips', REVIEW_RECEIVED: 'Review received', PAYMENT_TO_CONFIRM: 'Payment to confirm', PAYMENT_REMINDER: 'Payment reminders after a job', SUPPORT_UPDATED: 'Replies from UNRET support', ANNOUNCEMENT: 'News from UNRET', OFFER_REVISED: 'Offer revised', OFFER_REJECTED: 'Offer declined', AVAILABILITY_OPENED: 'A professional you follow is free', REFERRAL_UPDATED: 'Colleagues you invited',
};

const TITLES: Record<SettingsSection, string> = { profile: 'Personal details', addresses: 'Addresses', notifications: 'Notification settings', security: 'Security & sign-in', privacy: 'Privacy & data' };

export default function Settings() {
  const { t } = useT();
  // Opened from a row on the Account tab: only that part. Without a section: everything, as before.
  const { section } = useLocalSearchParams<{ section?: SettingsSection }>();
  const only = section && section in TITLES ? section : null;
  const show = (x: SettingsSection) => !only || only === x;
  const photo = useUploader('avatar');
  const th = useTheme();
  const { me, reload, logout } = useAuth();
  const prefs = useApi<any[]>('/notifications/preferences');
  const alerts = useApi<{ professionalId: string; name: string }[]>('/availability/alerts/mine');
  const emailQ = useApi<{ enabled: boolean; email: string | null; serviceConnected: boolean }>('/notifications/email');
  const setEmail = async (enabled: boolean) => { emailQ.setData({ ...emailQ.data!, enabled }); try { emailQ.setData(await api('/notifications/email', { method: 'PUT', body: { enabled } })); } catch (e) { setMsg({ tone: 'red', text: (e as Error).message }); emailQ.reload(); } };
  const testEmail = () => wrap(async () => { const r = await api<any>('/notifications/email/test', { method: 'POST' }); if (!r.sent) throw new Error(t('Add an email address to your account first')); }, t('Test email sent to {email}. Check your inbox (and spam folder).', { email: emailQ.data?.email ?? '' }));
  const [delPw, setDelPw] = useState<string | null>(null);
  const [delAck, setDelAck] = useState(false);
  const [delFinal, setDelFinal] = useState(false);
  const cancelDelete = () => { setDelPw(null); setDelAck(false); setDelFinal(false); };
  const [p, setP] = useState({ name: me?.name ?? '', city: me?.city ?? '', addressText: me?.addressText ?? '' });
  // Fill the form once the account has loaded (opening Settings directly).
  useEffect(() => { if (me) setP((x) => (x.name ? x : { name: me.name ?? '', city: me.city ?? '', addressText: me.addressText ?? '' })); }, [me?.id]);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const wrap = (fn: () => Promise<unknown>, ok: string) => fn().then(() => setMsg({ tone: 'green', text: ok })).catch((e) => setMsg({ tone: 'red', text: e.message }));
  const togglePush = (type: string, v: boolean) => {
    const next = prefs.data!.map((x) => (x.type === type ? { ...x, push: v } : x));
    prefs.setData(next);
    api('/notifications/preferences', { method: 'PUT', body: { items: next.map(({ type, inApp, email, push, sms }) => ({ type, inApp, email, push, sms })) } }).catch(() => undefined);
  };
  return (
    <Screen>
      {only && <Stack.Screen options={{ title: t(TITLES[only]) }} />}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {show('profile') && (
      <Section title={t('Personal details')}>
        <Card style={{ gap: 12 }}>
          <Row gap={12}>
            <Avatar name={p.name || me?.name || ''} url={me?.avatarUrl} size={64} />
            <Button small variant="outline" loading={photo.busy} title={`📷 ${t('Change photo')}`} onPress={async () => {
              const f = await photo.pickImage();
              if (f) await wrap(async () => { await api('/users/me', { method: 'PATCH', body: { avatarKey: f.key } }); await reload(); }, t('Profile saved.'));
            }} />
          </Row>
          {photo.error && <Text variant="small" color={th.danger}>{t(photo.error)}</Text>}
          <Field label={t('Full name')}><Input value={p.name} onChangeText={(name) => setP({ ...p, name })} /></Field>
          <Field label={t('City')}><CitySelect value={p.city} onChange={(city) => setP({ ...p, city })} allowEmpty /></Field>
          <Field label={t('Address')} hint={t('Pre-filled when you post requests. Never shown publicly.')}><Input value={p.addressText} onChangeText={(addressText) => setP({ ...p, addressText })} /></Field>
          <Button title={t('Save profile')} onPress={() => wrap(async () => { await api('/users/me', { method: 'PATCH', body: { ...p, city: p.city || undefined } }); await reload(); }, t('Profile saved.'))} />
        </Card>
      </Section>
      )}
      {show('notifications') && (<>
      <Section title={`✉️ ${t('Email notifications')}`}>
        <Card>
          {!emailQ.data ? <Loader /> : (
            <>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Text style={{ flex: 1 }}>{t('Email notifications')}</Text>
                <Switch value={emailQ.data.enabled} onValueChange={setEmail} trackColor={{ true: th.brand }} thumbColor="#fff" {...({ activeThumbColor: '#fff' } as object)} accessibilityLabel={t('Email notifications')} testID="email-switch" />
              </Row>
              <Text variant="small">{emailQ.data.enabled ? t('We email you about new requests, offers, messages and other updates at {email}.', { email: emailQ.data.email ?? '—' }) : t('Emails are off. You still get notifications in the app and on your phone.')}</Text>
              {emailQ.data.enabled && <Button small variant="outline" title={t('Send me a test email')} onPress={testEmail} />}
            </>
          )}
        </Card>
      </Section>
      <Section title={`${t('Notifications')} · ${t('Push')}`}>
        <Card>
          <Text variant="small">{t('Essential notifications (e.g. accepted offers, cancellations, payments) are always sent.')}</Text>
          {!prefs.data ? <Loader /> : prefs.data.filter((x) => !x.essential && LABELS[x.type]).map((x) => (
            <Row key={x.type} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <Text style={{ flex: 1 }}>{t(LABELS[x.type])}</Text>
              <Switch value={x.push} onValueChange={(v) => togglePush(x.type, v)} trackColor={{ true: th.brand }} accessibilityLabel={t(LABELS[x.type])} />
            </Row>
          ))}
        </Card>
      </Section>
      <Section title={`🔔 ${t('Notify me when free')}`}>
        <Card>
          <Text variant="small">{t('Busy professionals you follow. We notify you once as soon as they have free days, then the alert switches off.')}</Text>
          {!alerts.data?.length ? <Text variant="small">{t('No alerts yet. Open a professional’s profile and tap “Notify me when free”.')}</Text> : alerts.data.map((a) => (
            <Row key={a.professionalId} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <Text style={{ flex: 1, color: th.brand, fontWeight: '600' }} onPress={() => router.push(`/pros/${a.professionalId}`)}>{a.name}</Text>
              <Button small variant="ghost" title={t('Cancel alert')} onPress={async () => { await api(`/availability/${a.professionalId}/alert`, { method: 'DELETE' }); alerts.reload(); }} />
            </Row>
          ))}
        </Card>
      </Section>
      </>)}
      {show('security') && (<>
      <PhoneGate />
      <EmailAddressSection />
      <SecuritySection />
      </>)}
      {show('addresses') && (
      <Section title={`📍 ${t('My addresses')}`}>
        <AddressBook />
      </Section>
      )}
      {show('privacy') && (
      <Section title={t('Your data')}>
        <Card>
          <Text variant="small">{t('Download a copy of your personal data, or delete your account. Records needed by the other party or required by law (completed jobs, payments) are kept in anonymised form.')}</Text>
          {/* The download is made on the website (Settings → Your data), where the file can be saved. */}
          <Button variant="outline" title={t('Export my data')} onPress={() => Linking.openURL(`${WEB_ORIGIN}/settings`)} />
          {delPw === null ? (
            <Button variant="danger" title={t('Delete account')} onPress={() => setDelPw('')} />
          ) : (
            <View style={{ gap: 10 }}>
              <Alert tone="red">{t('This action is irreversible. Please think carefully before deleting your account.')}{'\n\n'}{t('Your profile, saved addresses, passkeys and open requests are removed and cannot be recovered. You will be signed out on all devices.')}</Alert>
              {!delFinal ? (
                <>
                  <Field label={t('Enter your password to delete your account')}>
                    <Input value={delPw} onChangeText={setDelPw} secureTextEntry autoComplete="current-password" textContentType="password" accessibilityLabel={t('Enter your password to delete your account')} />
                  </Field>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: 12 }}>
                    <Text variant="small" style={{ flex: 1 }}>{t('I understand that my account cannot be restored after it is deleted.')}</Text>
                    <Switch value={delAck} onValueChange={setDelAck} trackColor={{ true: th.brand }} accessibilityLabel={t('I understand that my account cannot be restored after it is deleted.')} />
                  </Row>
                  <Button variant="danger" title={t('Continue')} disabled={!delPw || !delAck} onPress={() => setDelFinal(true)} />
                  <Button variant="ghost" title={t('Cancel')} onPress={cancelDelete} />
                </>
              ) : (
                <>
                  <Text style={{ fontWeight: '600' }}>{t('Last step: are you sure you want to delete your account forever?')}</Text>
                  <Button variant="danger" title={t('Yes, delete my account forever')} onPress={() => wrap(async () => {
                    try { await api('/users/me', { method: 'DELETE', body: { password: delPw } }); } catch (err) { setDelFinal(false); throw err; }
                    await logout(); router.replace('/login');
                  }, t('Account deleted.'))} />
                  <Button variant="outline" title={t('No, keep my account')} onPress={cancelDelete} />
                </>
              )}
            </View>
          )}
        </Card>
      </Section>
      )}
      <View style={{ height: 20 }} />
    </Screen>
  );
}
