import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCategories } from '@/components/domain';
import { hero, useTheme } from '@/components/theme';
import { Badge, Button, Card, Loader, Row, Screen, Section, StatusBadge, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { InboxCard } from '@/components/cards';
import { api } from '@/lib/api';
import { dateTime, money, timeAgo } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { jobNeedsMe, requestHasOffersToChoose } from '@/lib/work';

export default function Home() {
  const { mode } = useAuth();
  return mode === 'professional' ? <ProHome /> : <CustomerHome />;
}

function ModeSwitch() {
  const { me, mode, setMode } = useAuth();
  const { t } = useT();
  const th = useTheme();
  if (!me?.professional) return null;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Mode')} style={{ flexDirection: 'row', alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, padding: 3, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' }}>
      {(['customer', 'professional'] as const).map((m) => {
        const on = mode === m;
        return (
          <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: on ? th.sun : 'transparent' }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: on ? th.onSun : hero.text }}>{m === 'customer' ? t('Customer') : t('Professional')}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Header({ subtitle, children }: { subtitle: string; children?: React.ReactNode }) {
  const { me } = useAuth();
  const { t } = useT();
  const th = useTheme();
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: hero.bg, overflow: 'hidden' }}>
      {/* Decorative sun and sparkles; purely visual. */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', inset: 0 }}>
        <View style={{ position: 'absolute', right: -70, top: -90, width: 240, height: 240, borderRadius: 120, backgroundColor: '#5b5ff0', opacity: 0.55 }} />
        <View style={{ position: 'absolute', right: -40, top: -60, width: 160, height: 160, borderRadius: 80, backgroundColor: '#7b7cfa', opacity: 0.45 }} />
        <View style={{ position: 'absolute', right: 22, top: 14, width: 34, height: 34, borderRadius: 17, backgroundColor: th.sun }} />
        <View style={{ position: 'absolute', left: -50, bottom: -80, width: 180, height: 180, borderRadius: 90, backgroundColor: hero.deep, opacity: 0.6 }} />
        {[[66, 30, 4], [96, 74, 3], [40, 150, 4], [14, 214, 3], [84, 250, 2]].map(([top, right, size], i) => (
          <View key={i} style={{ position: 'absolute', top, right, width: size, height: size, borderRadius: size, backgroundColor: th.sun }} />
        ))}
      </View>
      <View style={{ padding: 16, paddingBottom: 20, gap: 6 }}>
        <ModeSwitch />
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="title" color={hero.text}>{t('Hi, {name}', { name: me?.name.split(' ')[0] ?? '' })}</Text>
          <Pressable onPress={() => router.push('/notifications')} accessibilityRole="button" accessibilityLabel={t('Notifications')} hitSlop={10} style={{ marginRight: 46 }}><Text style={{ fontSize: 22, color: hero.text }}>🔔</Text></Pressable>
        </Row>
        <Text color={th.heroSub}>{subtitle}</Text>
        {children ? <View style={{ marginTop: 10 }}>{children}</View> : null}
      </View>
    </SafeAreaView>
  );
}

function CustomerHome() {
  const { t, intl } = useT();
  const th = useTheme();
  const { tree } = useCategories();
  const jobs = useApi<{ items: any[] }>('/jobs', { as: 'customer', filter: 'active', pageSize: 50 });
  const reqs = useApi<{ items: any[] }>('/requests/mine', { filter: 'active', pageSize: 50 });
  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <Header subtitle={t('What do you need help with?')}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <Button title={t('Post a request')} icon="＋" variant="sun" onPress={() => router.push('/requests/new')} style={{ flex: 1 }} />
          <Button title={t('Search')} icon="⌕" variant="glass" onPress={() => router.push('/search')} style={{ flex: 1 }} />
        </Row>
      </Header>
      <Screen onRefresh={() => { jobs.refresh(); reqs.refresh(); }} refreshing={jobs.refreshing}>

        {/* Jobs and requests have their own tabs; Home only shows how many and links there. */}
        <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
          <Shortcut icon="⚒" label={t('Upcoming and active jobs')} value={jobs.data?.items.length} alert={jobs.data?.items.filter((j) => jobNeedsMe(j, 'customer')).length} onPress={() => router.push('/(tabs)/jobs')} />
          <Shortcut icon="▤" label={t('Active requests')} value={reqs.data?.items.filter((r) => r.status !== 'OFFER_ACCEPTED').length} alert={reqs.data?.items.filter(requestHasOffersToChoose).length} alertLabel={t('with offers')} onPress={() => router.push('/(tabs)/requests')} />
        </Row>

        <Section title={t('Browse services')}>
          {tree.map((c) => (
            <Card key={c.id}>
              <Text variant="h2">{c.icon} {c.name}</Text>
              <Row gap={6}>
                {c.children.map((s) => (
                  <Pressable key={s.id} onPress={() => router.push({ pathname: '/search', params: { category: s.slug } })} accessibilityRole="button"
                    style={{ backgroundColor: th.sunk, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
                    <Text style={{ fontSize: 13, color: th.soft }}>{s.name}</Text>
                  </Pressable>
                ))}
              </Row>
            </Card>
          ))}
        </Section>
      </Screen>
    </View>
  );
}

function ProHome() {
  const { t, intl } = useT();
  const th = useTheme();
  const pro = useApi<any>('/professionals/me');
  const inbox = useApi<{ items: any[]; total: number }>('/requests/inbox', { filter: 'new', pageSize: 50 });
  const plan = useApi<any>('/subscriptions/summary');
  const jobs = useApi<{ items: any[] }>('/jobs', { as: 'professional', filter: 'active', pageSize: 50 });
  const offers = useApi<any[]>('/offers/mine');
  const [accepting, setAccepting] = useState<boolean | null>(null);
  useRealtime('notification', () => { inbox.reload(); jobs.reload(); offers.reload(); });
  if (!pro.data) return <Loader />;
  const p = pro.data;
  const on = accepting ?? p.acceptingRequests;
  const toggle = async () => {
    const v = !on; setAccepting(v);
    try { await api('/availability/me/settings', { method: 'PUT', body: { acceptingRequests: v } }); } catch { setAccepting(!v); }
  };

  // Jobs "on the roll": what needs me first, then work in progress, then the next visits.
  const all = jobs.data?.items ?? [];
  const start = (j: any) => (j.scheduledStartAt ? new Date(j.scheduledStartAt).getTime() : Infinity);
  const rank = (j: any) => (jobNeedsMe(j, 'professional') ? 0 : j.status === 'IN_PROGRESS' ? 1 : j.scheduledStartAt ? 2 : 3);
  const roll = [...all].sort((a, b) => rank(a) - rank(b) || start(a) - start(b));
  const next = all.filter((j) => j.scheduledStartAt && start(j) > Date.now() - 2 * 3600e3).sort((a, b) => start(a) - start(b))[0];
  const waiting = (offers.data ?? []).filter((o) => ['PENDING', 'MODIFICATION_REQUESTED'].includes(o.status) && o.request?.status !== 'CANCELLED')
    .sort((a, b) => (a.status === 'MODIFICATION_REQUESTED' ? 0 : 1) - (b.status === 'MODIFICATION_REQUESTED' ? 0 : 1));
  const limitReached = plan.data?.remainingToday === 0;
  const refresh = () => { pro.refresh(); inbox.refresh(); jobs.refresh(); offers.refresh(); plan.refresh(); };

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <Header subtitle={on ? t('You are receiving new requests') : t('New requests are paused')}>
        <Pressable onPress={toggle} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={t('Accepting new requests')}
          style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 10, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingVertical: 6, paddingLeft: 6, paddingRight: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' }}>
          <View style={{ width: 42, height: 24, borderRadius: 12, backgroundColor: on ? th.sun : 'rgba(255,255,255,0.35)', padding: 3, alignItems: on ? 'flex-end' : 'flex-start' }}>
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' }} />
          </View>
          <Text style={{ color: hero.text, fontWeight: '700', fontSize: 13 }}>{on ? t('Accepting new requests') : t('Paused — tap to resume')}</Text>
        </Pressable>
      </Header>
      <Screen onRefresh={refresh} refreshing={pro.refreshing}>
        {/* At a glance */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([
            [String(inbox.data?.total ?? '—'), t('new requests'), () => router.push('/(tabs)/requests')],
            [String(all.length), t('active jobs'), () => router.push('/(tabs)/jobs')],
            [String(waiting.length), t('offers waiting'), null],
            [p.ratingCount ? `★ ${p.ratingAvg.toFixed(1)}` : '—', t('{n} reviews', { n: p.ratingCount }), () => router.push(`/pros/${p.id}`)],
          ] as const).map(([v, l, go]) => (
            <Pressable key={l} onPress={go ?? undefined} disabled={!go} accessibilityRole={go ? 'button' : undefined}
              style={{ flex: 1, backgroundColor: th.card, borderRadius: 14, borderWidth: 1, borderColor: th.line, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', gap: 2 }}>
              <Text variant="h2" numberOfLines={1}>{v}</Text>
              <Text variant="small" numberOfLines={2} style={{ textAlign: 'center', fontSize: 11 }}>{l}</Text>
            </Pressable>
          ))}
        </View>

        {limitReached && (
          <Card onPress={() => router.push('/pro/plans')}>
            <Text variant="label">📈 {t('You reached today’s limit of new requests')}</Text>
            <Text variant="small">{t('More requests matched you, but your plan stops at {n} per day. See plans in Account.', { n: plan.data.requestsPerDay })}</Text>
          </Card>
        )}

        {p.visibility !== 'PUBLIC' && (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}><Text variant="h2">{t('Complete your profile ({n}%)', { n: p.completeness.percent })}</Text><StatusBadge status={p.visibility} /></Row>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: th.sunk, overflow: 'hidden' }}><View style={{ width: `${p.completeness.percent}%`, height: 6, backgroundColor: th.brand }} /></View>
            {p.completeness.checks.filter((c: any) => !c.done).map((c: any) => <Text key={c.key} variant="small">○ {t(c.label)}{c.essential ? ` (${t('Required')})` : ''}</Text>)}
            <Button small title={`✏️ ${t('Complete my profile')}`} onPress={() => router.push('/pro/profile')} />
          </Card>
        )}

        {next && (
          <Pressable onPress={() => router.push(`/jobs/${next.id}`)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 12, backgroundColor: th.brandSoft, borderRadius: 16, padding: 14, alignItems: 'center' }}>
            <View style={{ width: 58, alignItems: 'center', backgroundColor: th.card, borderRadius: 12, paddingVertical: 6 }}>
              <Text variant="small" style={{ color: th.brand, fontWeight: '700' }}>{new Date(next.scheduledStartAt).toLocaleDateString(intl, { month: 'short' }).toUpperCase()}</Text>
              <Text style={{ fontSize: 22, fontWeight: '800', color: th.text }}>{new Date(next.scheduledStartAt).getDate()}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="small" style={{ color: th.brand, fontWeight: '700' }}>{t('Next appointment')}</Text>
              <Text variant="label" numberOfLines={1}>{next.title}</Text>
              <Text variant="small" numberOfLines={1}>🕒 {new Date(next.scheduledStartAt).toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' })} · {next.customerName}{next.city ? ` · ${next.city}` : ''}</Text>
            </View>
            <Text style={{ color: th.brand, fontSize: 20 }}>›</Text>
          </Pressable>
        )}

        <Section title={t('New requests for you')} action={inbox.data?.total ? <Text color={th.brand} onPress={() => router.push('/(tabs)/requests')}>{t('See all ({n})', { n: inbox.data.total })}</Text> : undefined}>
          {inbox.loading ? <Loader /> : !inbox.data?.items.length
            ? <Card><Text variant="small">{on ? t('No new requests right now. We notify you as soon as a matching request is posted.') : t('New requests are paused. Turn them on at the top to receive requests again.')}</Text></Card>
            : inbox.data.items.slice(0, 3).map((r) => <InboxCard key={r.requestId} r={r} />)}
        </Section>

        <Section title={t('On the roll')} action={all.length ? <Text color={th.brand} onPress={() => router.push('/(tabs)/jobs')}>{t('See all ({n})', { n: all.length })}</Text> : undefined}>
          {!roll.length ? <Card><Text variant="small">{t('No active jobs. When a customer accepts your offer, the job appears here.')}</Text></Card> : roll.slice(0, 4).map((j) => (
            <Card key={j.id} onPress={() => router.push(`/jobs/${j.id}`)}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><Text variant="label" numberOfLines={1} style={{ flex: 1 }}>{j.title}</Text><StatusBadge status={j.status} /></Row>
              <Text variant="small">{j.customerName} · {money(j.agreedPriceMinor, j.currency, intl)} · {j.scheduledStartAt ? dateTime(j.scheduledStartAt, intl) : t('Not scheduled yet')}</Text>
              {jobNeedsMe(j, 'professional') && <Badge tone="violet">{j.paymentActionForMe ? t('Confirm the payment') : j.awaitingMyConfirmation ? t('Mark the work as done') : t('Needs your action')}</Badge>}
            </Card>
          ))}
        </Section>

        <Section title={t('Your offers')}>
          {!waiting.length ? <Card><Text variant="small">{t('Offers you send appear here until the customer answers.')}</Text></Card> : (
            <>
            {waiting.slice(0, 3).map((o) => (
                <Card key={o.id} onPress={() => router.push(`/pro/requests/${o.request.id}`)}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>{o.request.title}</Text>
                    {o.status === 'MODIFICATION_REQUESTED' ? <Badge tone="amber">{t('Changes requested')}</Badge> : <Badge tone="blue">{t('Waiting for the customer')}</Badge>}
                  </Row>
                  <Text variant="small">{o.latest ? money(o.latest.priceMinor, o.latest.currency ?? 'RON', intl) : ''}{o.request.city ? ` · ${o.request.city}` : ''} · {t('sent {when}', { when: timeAgo(o.createdAt, intl) })}</Text>
                </Card>
              ))}
            </>
          )}
        </Section>
      </Screen>
    </View>
  );
}

/** A tile on Home that opens one of the tabs (Jobs / Requests) and says how many things are there. */
function Shortcut({ icon, label, value, alert, alertLabel, onPress }: { icon: string; label: string; value?: number; alert?: number; alertLabel?: string; onPress: () => void }) {
  const th = useTheme();
  const { t } = useT();
  return (
    <Card style={{ flex: 1 }} onPress={onPress}>
      <Row style={{ justifyContent: 'space-between' }}><Text style={{ fontSize: 20, color: th.brand }}>{icon}</Text><Text color={th.brand}>›</Text></Row>
      <Text variant="title">{value ?? '—'}</Text>
      <Text variant="small" numberOfLines={2}>{label}</Text>
      {!!alert && <Badge tone="violet">{alertLabel ? `${alert} ${alertLabel}` : t('{n} need your action', { n: alert })}</Badge>}
    </Card>
  );
}
