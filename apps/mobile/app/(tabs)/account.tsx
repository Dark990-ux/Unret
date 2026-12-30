import { router, useFocusEffect } from 'expo-router';
import { useAppConfig } from '@/components/beta';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Switch, View } from 'react-native';
import { COMPANY, CONSUMER_LINKS, LOCALES } from '@unret/shared';
import { hero, radius, useTheme } from '@/components/theme';
import { Alert, Avatar, Button, Card, Divider, Row, Screen, Segmented, Text } from '@/components/ui';
import { useUploader } from '@/components/domain';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { type AccountSummary, type SettingsSection, profileSteps } from '@/lib/account';
import { money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import Constants from 'expo-constants';
import { WEB_ORIGIN } from '@/lib/api-origin';

const openSection = (section: SettingsSection) => router.push({ pathname: '/settings', params: { section } });

export default function Account() {
  const { t, intl, locale, setLocale } = useT();
  const th = useTheme();
  const { me, mode, setMode, logout, reload } = useAuth();
  const beta = useAppConfig();
  const co = { ...COMPANY, ...(beta?.company ?? {}) };
  const avail = useApi<any>(me?.professional && mode === 'professional' ? '/availability/me' : null);
  const summary = useApi<AccountSummary>(me ? '/users/me/summary' : null);
  // Coming back from Settings: show the new numbers and checklist.
  useFocusEffect(useCallback(() => { summary.reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []));
  const photo = useUploader('avatar');
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  if (!me) return null;
  const s = summary.data;
  const toggleAccepting = async (v: boolean) => {
    const r = await api('/availability/me/settings', { method: 'PUT', body: { acceptingRequests: v } });
    avail.setData({ ...avail.data, settings: r });
  };
  const changePhoto = async () => {
    setPhotoErr(null);
    const f = await photo.pickImage();
    if (!f) return;
    try { await api('/users/me', { method: 'PATCH', body: { avatarKey: f.key } }); await reload(); summary.reload(); } catch (e) { setPhotoErr((e as Error).message); }
  };
  const steps = s ? profileSteps(s) : [];
  const done = steps.filter((x) => x.done).length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const since = new Date(s?.memberSince ?? me.createdAt ?? Date.now()).toLocaleDateString(intl, { month: 'long', year: 'numeric' });
  const badges = [me.emailVerified && me.email ? t('Email confirmed') : null, me.phoneVerifiedAt ? t('Phone confirmed') : null, me.mfaEnabled ? t('Two-step sign-in on') : null, me.professional ? t('Professional') : null].filter(Boolean) as string[];
  const customer = mode !== 'professional';

  const modeCard = (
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
  );

  return (
    <Screen onRefresh={() => { summary.reload(); reload(); }} refreshing={false}>
      {/* Who you are */}
      <View style={{ backgroundColor: hero.bg, borderRadius: 24, padding: 20, gap: 14, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', right: -50, top: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,200,61,0.22)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: -40, bottom: -80, width: 200, height: 200, borderRadius: 100, backgroundColor: hero.deep, opacity: 0.6 }} />
        <Row gap={14} style={{ flexWrap: 'nowrap' }}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel={t('Change photo')} style={{ borderRadius: 40, borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)' }}>
            <Avatar name={me.name} url={me.avatarUrl} size={72} />
            <View style={{ position: 'absolute', right: -4, bottom: -4, width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              {photo.busy ? <ActivityIndicator size="small" color={hero.bg} /> : <Text style={{ fontSize: 13 }}>📷</Text>}
            </View>
          </Pressable>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="h2" style={{ color: '#fff', fontSize: 22 }} numberOfLines={1}>{me.name}</Text>
            <Text variant="small" style={{ color: 'rgba(255,255,255,0.85)' }} numberOfLines={1}>{me.email ?? me.phone}</Text>
            <Text variant="small" style={{ color: 'rgba(255,255,255,0.7)' }}>{t('Member since {date}', { date: since })}{me.city ? ` · ${me.city}` : ''}</Text>
          </View>
        </Row>
        {badges.length > 0 && (
          <Row gap={6}>
            {badges.map((b) => <View key={b} style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>✓ {b}</Text></View>)}
          </Row>
        )}
        {(photoErr || photo.error) && <Text style={{ color: hero.text, fontSize: 13 }}>{t(photoErr ?? photo.error ?? '')}</Text>}
        <Row gap={8}>
          <Pressable onPress={() => openSection('profile')} accessibilityRole="button" style={({ pressed }) => ({ backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, opacity: pressed ? 0.8 : 1 })}>
            <Text style={{ color: hero.deep, fontWeight: '700' }}>{t('Edit profile')}</Text>
          </Pressable>
          {customer && (
            <Pressable onPress={() => router.push('/requests/new')} accessibilityRole="button" style={({ pressed }) => ({ borderColor: 'rgba(255,255,255,0.5)', borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, opacity: pressed ? 0.8 : 1 })}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>＋ {t('Post a request')}</Text>
            </Pressable>
          )}
        </Row>
      </View>

      {customer && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityLabel={t('Your activity in numbers')}>
          <Tile icon="📋" label={t('Active requests')} value={s?.requests.open} />
          <Tile icon="🧰" label={t('Jobs finished')} value={s?.jobs.completed} />
          <Tile icon="🤝" label={t('Professionals hired')} value={s?.professionals.hired} />
          <Tile icon="💳" label={t('Paid through UNRET')} value={s ? money(s.paid.amountMinor, s.paid.currency, intl) : undefined} />
        </View>
      )}

      {s && (
        <Card>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{t('Profile strength')}</Text>
              <Text variant="small">{pct === 100 ? t('Your account is complete and protected.') : t('{n} of {m} steps done', { n: done, m: steps.length })}</Text>
            </View>
            <Text style={{ fontSize: 22, fontWeight: '800', color: pct === 100 ? '#059669' : th.brand }}>{pct}%</Text>
          </Row>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: th.sunk, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
            <View style={{ width: `${pct}%`, height: 8, borderRadius: 4, backgroundColor: pct === 100 ? '#10b981' : th.brand }} />
          </View>
          {steps.filter((x) => !x.done).slice(0, 3).map((x) => (
            <Pressable key={x.label} onPress={() => openSection(x.section)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderStyle: 'dashed', borderColor: th.brand, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 13 }}>{x.icon}</Text></View>
              <Text style={{ flex: 1, color: th.soft }}>{t(x.label)}</Text>
              <Text style={{ color: th.muted, fontSize: 18 }}>›</Text>
            </Pressable>
          ))}
        </Card>
      )}

      {customer && !!s?.reviews.toWrite && <Todo text={t('{n} finished jobs are waiting for your review', { n: s.reviews.toWrite })} onPress={() => router.push('/(tabs)/jobs')} />}
      {customer && !!s?.requests.drafts && <Todo text={t('{n} unfinished requests (drafts)', { n: s.requests.drafts })} onPress={() => router.push('/(tabs)/requests')} />}

      {me.professional && modeCard}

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

      {customer && (
        <Group title={t('Your activity')} rows={[
          { icon: '📋', tint: th.brandSoft, title: t('My requests'), sub: s ? t('{n} active', { n: s.requests.open }) : '', onPress: () => router.push('/(tabs)/requests') },
          { icon: '🧰', tint: th.sunSoft, title: t('Jobs'), sub: s ? t('{n} in progress · {m} finished', { n: s.jobs.active, m: s.jobs.completed }) : '', onPress: () => router.push('/(tabs)/jobs') },
          { icon: '💬', tint: '#e0f2fe', title: t('Messages'), sub: t('Chats with professionals'), onPress: () => router.push('/(tabs)/messages') },
          { icon: '❤️', tint: '#ffe4e6', title: t('Your professionals'), sub: s ? t('{n} saved', { n: s.professionals.saved }) : '', onPress: () => router.push('/my-pros') },
          { icon: '🔔', tint: th.sunSoft, title: t('Notifications'), sub: t('Everything that happened lately'), onPress: () => router.push('/notifications') },
        ]} />
      )}

      <Group title={t('Account settings')} rows={[
        { icon: '👤', tint: th.brandSoft, title: t('Personal details'), sub: t('Name, photo, city'), onPress: () => openSection('profile') },
        { icon: '📍', tint: '#d1fae5', title: t('Addresses'), sub: s ? t('{n} saved', { n: s.addresses }) : '', onPress: () => openSection('addresses') },
        { icon: '⚙️', tint: th.sunSoft, title: t('Notification settings'), sub: t('What we send you, and where'), onPress: () => openSection('notifications') },
        { icon: '🔐', tint: '#ede9fe', title: t('Security & sign-in'), sub: s ? (s.security.twoFactor || s.security.passkeys ? t('Protected') : t('Add extra protection')) : '', onPress: () => openSection('security') },
        { icon: '🗂️', tint: th.sunk, title: t('Privacy & data'), sub: t('Download or delete your data'), onPress: () => openSection('privacy') },
      ]} />

      {!me.professional && modeCard}

      <Card>
        <Text variant="h2">{t('Language')}</Text>
        <Segmented value={locale} onChange={(l) => setLocale(l)} items={LOCALES.map((l) => ({ value: l.code, label: l.label }))} />
      </Card>
      {me.role === 'ADMIN' && <Alert tone="blue">{t('Administration is available on the website.')}</Alert>}
      <Card>
        <Text variant="h2">🛟 {t('Help & support')}</Text>
        <Text variant="small">{t('Questions, problems or ideas? Write to the team that runs UNRET.')}</Text>
        <Row>
          <Button small title={t('Help & support')} onPress={() => router.push('/help')} />
          <Button small variant="outline" title={t('Report a problem')} onPress={() => router.push({ pathname: '/help/new', params: { kind: 'problem' } })} />
        </Row>
        {beta?.beta && <Button title={`💬 ${t('Send feedback')}`} variant="outline" onPress={() => router.push({ pathname: '/feedback', params: { from: 'account' } })} />}
      </Card>
      {/* Legal and privacy (the documents live on the website). */}
      <Card>
        <Text variant="h2">⚖️ {t('Legal and privacy')}</Text>
        {([['Terms of service', '/terms'], ['Privacy policy', '/privacy'], ['Cookie policy', '/cookies'], ['Download my data', '/settings']] as const).map(([l, path]) => (
          <Button key={path} title={t(l)} variant="ghost" onPress={() => Linking.openURL(`${WEB_ORIGIN}${path}`)} style={{ justifyContent: 'flex-start' }} />
        ))}
        <Text variant="small">{co.legalName} · {t('Fiscal code')} {co.cui} · {co.tradeRegister}</Text>
        <Text variant="small" color={th.brand} onPress={() => Linking.openURL(CONSUMER_LINKS.anpcSal)}>ANPC · {t('Alternative dispute resolution (SAL)')} ›</Text>
      </Card>
      <Button title={t('Sign out')} variant="outline" onPress={async () => { await logout(); router.replace('/login'); }} />
      <Text variant="small" style={{ textAlign: 'center' }}>UNRET · {t('Version')} {Constants.expoConfig?.version}</Text>
    </Screen>
  );
}

function Tile({ icon, label, value }: { icon: string; label: string; value: string | number | undefined }) {
  const th = useTheme();
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: th.card, borderRadius: radius.lg, borderWidth: 1, borderColor: th.line, padding: 14, gap: 4 }}>
      <Text variant="small" numberOfLines={2}>{icon} {label}</Text>
      {value === undefined ? <View style={{ height: 24, width: 40, borderRadius: 6, backgroundColor: th.sunk }} /> : <Text style={{ fontSize: 20, fontWeight: '700', color: th.text }} numberOfLines={1} adjustsFontSizeToFit>{String(value)}</Text>}
    </View>
  );
}

function Todo({ text, onPress }: { text: string; onPress: () => void }) {
  const th = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: th.sunSoft, borderColor: th.sun, borderWidth: 1, borderRadius: radius.lg, padding: 12, opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ fontSize: 16 }}>⭐</Text>
      <Text style={{ flex: 1, color: th.text, fontWeight: '600' }}>{text}</Text>
      <Text style={{ color: th.muted, fontSize: 18 }}>›</Text>
    </Pressable>
  );
}

type GroupRow = { icon: string; tint: string; title: string; sub: string; onPress: () => void };
function Group({ title, rows }: { title: string; rows: GroupRow[] }) {
  const th = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text variant="small" style={{ fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginLeft: 4 }}>{title}</Text>
      <View style={{ backgroundColor: th.card, borderRadius: radius.lg, borderWidth: 1, borderColor: th.line, overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <Pressable key={r.title} onPress={r.onPress} accessibilityRole="button" accessibilityLabel={r.sub ? `${r.title}, ${r.sub}` : r.title}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60, backgroundColor: pressed ? th.sunk : 'transparent', borderTopWidth: i ? 1 : 0, borderTopColor: th.line })}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: r.tint, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 18 }}>{r.icon}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: th.text }}>{r.title}</Text>
              {!!r.sub && <Text variant="small" numberOfLines={1}>{r.sub}</Text>}
            </View>
            <Text style={{ color: th.muted, fontSize: 22 }}>›</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
