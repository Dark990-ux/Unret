import { router } from 'expo-router';
import { Linking, Switch, View } from 'react-native';
import { COMPANY, CONSUMER_LINKS, LOCALES } from '@unret/shared';
import { useTheme } from '@/components/theme';
import { Alert, Avatar, Badge, Button, Card, Divider, Row, Screen, Segmented, StatusBadge, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { UsageCard } from '@/components/plans';
import { useT } from '@/lib/i18n';
import Constants from 'expo-constants';

export default function Account() {
  const { t, locale, setLocale } = useT();
  const th = useTheme();
  const { me, mode, setMode, logout } = useAuth();
  const avail = useApi<any>(me?.professional && mode === 'professional' ? '/availability/me' : null);
  const plan = useApi<any>(me?.professional && mode === 'professional' ? '/subscriptions/summary' : null);
  if (!me) return null;
  const toggleAccepting = async (v: boolean) => {
    const s = await api('/availability/me/settings', { method: 'PUT', body: { acceptingRequests: v } });
    avail.setData({ ...avail.data, settings: s });
  };
  return (
    <Screen>
      <Card>
        <Row style={{ flexWrap: 'nowrap' }} gap={12}>
          <Avatar name={me.name} size={56} />
          <View style={{ flex: 1 }}><Text variant="h2">{me.name}</Text><Text variant="small">{me.email ?? me.phone}</Text></View>
        </Row>
        {me.professional && <Row gap={6}><Badge tone="blue">{t('Professional')}</Badge><StatusBadge status={me.professional.visibility} /></Row>}
      </Card>

      <Card>
        <Text variant="h2">{t('Mode')}</Text>
        {me.professional ? (
          <Segmented value={mode} onChange={(m) => { setMode(m); router.replace('/(tabs)'); }} items={[{ value: 'customer', label: t('Customer mode') }, { value: 'professional', label: t('Professional mode') }]} />
        ) : (
          <>
            <Text variant="small">{t('Receive requests from customers in your area, send offers, manage your calendar and build your reputation — all in one place.')}</Text>
            <Button title={t('Offer your services')} variant="soft" onPress={() => router.push('/pro/onboard')} />
          </>
        )}
      </Card>

      {/* Plan (subscription): how many requests per day, and upgrades. */}
      {mode === 'professional' && plan.data && (
        <View style={{ gap: 6 }}>
          <Text variant="h2">👑 {t('Your plan')}</Text>
          <UsageCard s={plan.data} compact />
        </View>
      )}

      {mode === 'professional' && avail.data && (
        <Card>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}><Text variant="label">{t('Accepting new requests')}</Text><Text variant="small">{t('Turn off to temporarily pause new requests (holidays, fully booked).')}</Text></View>
            <Switch value={avail.data.settings.acceptingRequests} onValueChange={toggleAccepting} trackColor={{ true: th.brand }} accessibilityLabel={t('Accepting new requests')} thumbColor="#fff" {...({ activeThumbColor: '#fff' } as object)} />
          </Row>
          <Divider />
          <Button title={`✏️ ${t('Edit profile')}`} onPress={() => router.push('/pro/profile')} />
          <Button title={t('Calendar & availability')} variant="outline" onPress={() => router.push('/pro/availability')} />
          <Button title={`📋 ${t('Offer templates')}`} variant="outline" onPress={() => router.push('/pro/templates')} />
          <Button title={`📊 ${t('Earnings report')}`} variant="outline" onPress={() => router.push('/pro/earnings')} />
          <Button title={`🎁 ${t('Invite a colleague')}`} variant="outline" onPress={() => router.push('/pro/invite')} />
          <Button title={`🏦 ${t('Payout account (IBAN)')}`} variant="outline" onPress={() => router.push('/pro/payout')} />
          <Button title={t('View public profile')} variant="ghost" onPress={() => router.push(`/pros/${me.professional!.id}`)} />
        </Card>
      )}

      <Card>
        <Text variant="h2">{t('Language')}</Text>
        <Segmented value={locale} onChange={(l) => { setLocale(l); api('/users/me', { method: 'PATCH', body: { preferredLanguage: l } }).catch(() => undefined); }} items={LOCALES.map((l) => ({ value: l.code, label: l.label }))} />
      </Card>

      <Card>
        <Button title={t('Notifications')} variant="ghost" onPress={() => router.push('/notifications')} style={{ justifyContent: 'flex-start' }} />
        <Button title={`♥ ${t('Your professionals')}`} variant="ghost" onPress={() => router.push('/my-pros')} style={{ justifyContent: 'flex-start' }} />
        <Button title={t('Settings')} variant="ghost" onPress={() => router.push('/settings')} style={{ justifyContent: 'flex-start' }} />
      </Card>
      {me.role === 'ADMIN' && <Alert tone="blue">{t('Administration is available on the website.')}</Alert>}
      <Card>
        <Text variant="h2">🛟 {t('Help & support')}</Text>
        <Text variant="small">{t('Questions, problems or ideas? Write to the team that runs UNRET.')}</Text>
        <Row>
          <Button small title={t('Help & support')} onPress={() => router.push('/help')} />
          <Button small variant="outline" title={t('Report a problem')} onPress={() => router.push({ pathname: '/help/new', params: { kind: 'problem' } })} />
        </Row>
      </Card>
      {/* Legal and privacy (the documents live on the website). */}
      <Card>
        <Text variant="h2">⚖️ {t('Legal and privacy')}</Text>
        {([['Terms of service', '/terms'], ['Privacy policy', '/privacy'], ['Cookie policy', '/cookies'], ['Download my data', '/settings']] as const).map(([l, path]) => (
          <Button key={path} title={t(l)} variant="ghost" onPress={() => Linking.openURL(`${process.env.EXPO_PUBLIC_WEB_URL || 'https://unret.ro'}${path}`)} style={{ justifyContent: 'flex-start' }} />
        ))}
        <Text variant="small">{COMPANY.legalName} · {t('Fiscal code')} {COMPANY.cui} · {COMPANY.tradeRegister}</Text>
        <Text variant="small" color={th.brand} onPress={() => Linking.openURL(CONSUMER_LINKS.anpcSal)}>ANPC · {t('Alternative dispute resolution (SAL)')} ›</Text>
      </Card>
      <Button title={t('Sign out')} variant="outline" onPress={async () => { await logout(); router.replace('/login'); }} />
      <Text variant="small" style={{ textAlign: 'center' }}>UNRET · {t('Version')} {Constants.expoConfig?.version}</Text>
    </Screen>
  );
}
