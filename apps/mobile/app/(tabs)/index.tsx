import { router } from 'expo-router';
import { BetaPill, NoticeCard } from '@/components/beta';
import { useState } from 'react';
import { Pressable, ScrollView, Share, View } from 'react-native';
import { MyPro, MyProCard } from '@/components/my-pros';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCategories } from '@/components/domain';
import { hero, useTheme } from '@/components/theme';
import { Alert, Badge, Button, Card, Input, Loader, Row, Screen, Section, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { money, timeAgo } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { PhoneGate } from '@/components/phone-verify';
import { jobNeedsMe, requestHasOffersToChoose } from '@/lib/work';
import { WEB_ORIGIN } from '@/lib/api-origin';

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
        <Row style={{ gap: 8, flexWrap: 'wrap' }}><ModeSwitch /><BetaPill /></Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="title" color={hero.text}>{t('Hi, {name}', { name: me?.name.split(' ')[0] ?? '' })}</Text>
          <Pressable onPress={() => router.push('/notifications')} accessibilityRole="button" accessibilityLabel={t('Notifications')} hitSlop={10} style={{ marginRight: 46 }}><Text style={{ fontSize: 22, color: hero.text }}>🔔</Text></Pressable>
        </Row>
        <Text color={th.heroSub}>{subtitle}</Text>
        {children ? <View style={{ marginTop: 10 }}>{children}</View> : null}
        <NoticeCard />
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
  const myPros = useApi<MyPro[]>('/rebook/professionals');
  const welcome = useApi<{ title: string } | null>('/coupons/welcome');
  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <Header subtitle={t('What do you need help with?')}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <Button title={t('Post a request')} icon="＋" variant="sun" onPress={() => router.push('/requests/new')} style={{ flex: 1 }} />
          <Button title={t('Search')} icon="⌕" variant="glass" onPress={() => router.push('/search')} style={{ flex: 1 }} />
        </Row>
      </Header>
      <Screen onRefresh={() => { jobs.refresh(); reqs.refresh(); myPros.refresh(); }} refreshing={jobs.refreshing}>
        <PhoneGate />

        {/* Jobs and requests have their own tabs; Home only shows how many and links there. */}
        <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
          <Shortcut icon="⚒" label={t('Upcoming and active jobs')} value={jobs.data?.items.length} alert={jobs.data?.items.filter((j) => jobNeedsMe(j, 'customer')).length} onPress={() => router.push('/(tabs)/jobs')} />
          <Shortcut icon="▤" label={t('Active requests')} value={reqs.data?.items.filter((r) => r.status !== 'OFFER_ACCEPTED').length} alert={reqs.data?.items.filter(requestHasOffersToChoose).length} alertLabel={t('with offers')} onPress={() => router.push('/(tabs)/requests')} />
        </Row>

        {welcome.data && <Card style={{ backgroundColor: th.sunSoft, borderColor: th.sunSoft }}><Text style={{ color: th.onSun }}>🎁 <Text style={{ fontWeight: '700', color: th.onSun }}>{welcome.data.title}</Text> · {t('Applied by itself when you pay your first job through UNRET.')}</Text></Card>}
        {(myPros.data?.length ?? 0) > 0 && (
          <Section title={`🔁 ${t('Book again')}`} action={<Text variant="small" style={{ color: th.brand }} onPress={() => router.push('/my-pros')}>{t('See all')} ›</Text>}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {myPros.data!.slice(0, 6).map((p) => <MyProCard key={p.professionalId} p={p} compact />)}
            </ScrollView>
          </Section>
        )}

        <Section title={t('Browse services')}>
          <OtherServiceSearch />
          {tree.filter((c) => !(c.slug === 'other-services' && c.children.every((s) => s.slug === 'other'))).map((c) => (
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
  const dash = useApi<any>('/professionals/me/dashboard');
  const [accepting, setAccepting] = useState<boolean | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useRealtime('notification', () => dash.reload());
  if (!pro.data) return <Loader />;
  const p = pro.data;
  const d = dash.data;
  const on = accepting ?? p.acceptingRequests;
  const toggle = async () => {
    const v = !on; setAccepting(v);
    try { await api('/availability/me/settings', { method: 'PUT', body: { acceptingRequests: v } }); } catch { setAccepting(!v); }
  };
  const flash = (x: string) => { setNote(x); setTimeout(() => setNote(null), 2500); };
  const share = async () => {
    const url = `${WEB_ORIGIN}/pros/${p.id}`;
    const message = t('{name} on UNRET: {url}', { name: p.displayName, url });
    try { await Share.share({ message, url, title: p.displayName }); }
    catch { try { await (globalThis as any).navigator.clipboard.writeText(url); flash(t('Link to your profile copied')); } catch { flash(url); } }
  };
  const sendReply = async () => {
    if (!d?.latestReview || !reply?.trim()) return;
    setBusy(true);
    try { await api(`/reviews/${d.latestReview.id}/respond`, { body: { response: reply.trim() } }); setReply(null); dash.reload(); flash(t('Your reply is published.')); }
    catch (e) { flash((e as Error).message); } finally { setBusy(false); }
  };
  const time = (x: string) => new Date(x).toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit', timeZone: d?.timezone });
  const dayName = (ymd: string, style: 'short' | 'long' = 'short') => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(intl, { weekday: style, timeZone: 'UTC' });
  const e = d?.earnings;
  const maxMonth = Math.max(1, ...(e?.months ?? []).map((m: any) => m.minor));
  const change = e && e.lastMonthMinor > 0 ? Math.round(((e.thisMonthMinor - e.lastMonthMinor) / e.lastMonthMinor) * 100) : null;

  // Tips that actually apply to this professional (at most 3).
  const tips: { icon: string; text: string; go: () => void }[] = [];
  if (!on) tips.push({ icon: '⏸', text: t('New requests are paused. Turn them on at the top when you are ready for work.'), go: toggle });
  for (const c of (p.completeness?.checks ?? []).filter((x: any) => !x.done)) tips.push({ icon: '✏️', text: t('Add to your profile: {item}', { item: t(c.label) }), go: () => router.push('/pro/profile') });
  if ((p.portfolio?.length ?? 0) < 3) tips.push({ icon: '📷', text: t('Profiles with at least 3 photos of real work get more requests.'), go: () => router.push('/pro/profile') });
  if (d?.performance.avgResponseMinutes > 120) tips.push({ icon: '⚡', text: t('Reply faster: customers often choose one of the first offers.'), go: () => router.push('/(tabs)/requests') });
  if (d?.offers30d.sent >= 5 && d.offers30d.winRate < 25) tips.push({ icon: '💬', text: t('Few of your offers are accepted. Add more details and a clear price to stand out.'), go: () => router.push('/(tabs)/requests') });
  if (d?.latestReview && !d.latestReview.answered) tips.push({ icon: '⭐', text: t('Reply to {name}’s review: it shows customers you care.', { name: d.latestReview.customerName }), go: () => setReply('') });

  const actions: [string, string, () => void][] = [
    ['📅', t('Calendar'), () => router.push('/pro/availability')],
    ['✏️', t('Edit profile'), () => router.push('/pro/profile')],
    ['📷', t('Add work photo'), () => router.push('/pro/profile')],
    ['🔗', t('Share profile'), share],
    ['🏦', t('Payouts'), () => router.push('/pro/payout')],
    ['👁', t('My public page'), () => router.push(`/pros/${p.id}`)],
  ];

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
      <Screen onRefresh={() => { pro.refresh(); dash.refresh(); }} refreshing={pro.refreshing || dash.refreshing}>
        <PhoneGate />
        {note && <Alert tone="blue">{note}</Alert>}
        {!d ? <Loader /> : (
          <>
            {/* Today + the week */}
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <Text variant="small" style={{ color: th.brand, fontWeight: '700' }}>{t('Today')}</Text>
                  <Text variant="h2">{new Date(`${d.today}T12:00:00Z`).toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</Text>
                </View>
                <Text style={{ fontSize: 28 }}>{d.todayVisits.length ? '🧰' : '☕'}</Text>
              </Row>
              {d.todayVisits.length ? d.todayVisits.map((v: any) => (
                <Pressable key={v.id} onPress={() => router.push(`/jobs/${v.id}`)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 6 }}>
                  <View style={{ width: 54, alignItems: 'center', backgroundColor: th.brandSoft, borderRadius: 10, paddingVertical: 6 }}><Text variant="label" style={{ color: th.brand }}>{time(v.startsAt)}</Text></View>
                  <View style={{ flex: 1 }}><Text variant="label" numberOfLines={1}>{v.title}</Text><Text variant="small" numberOfLines={1}>{v.customerName}{v.city ? ` · ${v.city}` : ''}</Text></View>
                  <Text style={{ color: th.brand, fontSize: 18 }}>›</Text>
                </Pressable>
              )) : (
                <Text variant="small">{d.nextVisit ? t('No visits today. Next: {day} at {time}, {title}', { day: dayName(d.nextVisit.day, 'long'), time: time(d.nextVisit.startsAt), title: d.nextVisit.title }) : t('No visits planned. A free day to send offers!')}</Text>
              )}
              <Pressable onPress={() => router.push('/pro/availability')} accessibilityRole="button" accessibilityLabel={t('Calendar')} style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                {d.week.map((w: any, i: number) => (
                  <View key={w.day} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: i === 0 ? th.brand : th.sunk, gap: 2 }}>
                    <Text style={{ fontSize: 11, color: i === 0 ? th.onBrand : th.muted }}>{dayName(w.day).slice(0, 2)}</Text>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: i === 0 ? th.onBrand : th.text }}>{Number(w.day.slice(8))}</Text>
                    <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>{Array.from({ length: Math.min(w.visits, 3) }).map((_, k) => <View key={k} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: i === 0 ? th.sun : th.brand }} />)}</View>
                  </View>
                ))}
              </Pressable>
            </Card>

            {/* Earnings */}
            <Card onPress={() => router.push('/pro/payout')}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ gap: 2 }}>
                  <Text variant="small">{t('Earned this month')}</Text>
                  <Text style={{ fontSize: 28, fontWeight: '800', color: th.text }}>{money(e.thisMonthMinor, e.currency, intl)}</Text>
                  {change !== null && <Text variant="small" style={{ color: change >= 0 ? '#15803d' : th.danger, fontWeight: '600' }}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}% {t('vs last month')}</Text>}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 56 }}>
                  {e.months.map((m: any, i: number) => (
                    <View key={m.month} style={{ alignItems: 'center', gap: 3 }}>
                      <View style={{ width: 12, height: Math.max(3, (m.minor / maxMonth) * 44), borderRadius: 4, backgroundColor: i === e.months.length - 1 ? th.brand : th.line }} />
                      <Text style={{ fontSize: 9, color: th.muted }}>{new Date(`${m.month}-15T12:00:00Z`).toLocaleDateString(intl, { month: 'narrow', timeZone: 'UTC' })}</Text>
                    </View>
                  ))}
                </View>
              </Row>
              {e.heldMinor > 0 && <Text variant="small">💳 {t('{amount} paid through UNRET, sent to you when the jobs are done', { amount: money(e.heldMinor, e.currency, intl) })}</Text>}
            </Card>

            {/* How you're doing (last 30 days) */}
            <Section title={t('How you’re doing')}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {([
                  [d.offers30d.winRate != null ? `${d.offers30d.winRate}%` : '—', t('offers accepted'), t('{won} of {sent} in 30 days', { won: d.offers30d.won, sent: d.offers30d.sent })],
                  [d.performance.avgResponseMinutes ? (d.performance.avgResponseMinutes < 60 ? t('{n} min', { n: d.performance.avgResponseMinutes }) : t('{n} h', { n: Math.round(d.performance.avgResponseMinutes / 60) })) : '—', t('average reply time'), d.performance.avgResponseMinutes > 120 ? t('Faster replies win more jobs') : t('Good, keep it up')],
                  [d.performance.ratingCount ? `★ ${d.performance.ratingAvg.toFixed(1)}` : '—', t('rating'), t('{n} reviews', { n: d.performance.ratingCount })],
                  [String(d.performance.completedJobs), t('jobs completed'), t('on UNRET')],
                ] as const).map(([v, l, h]) => (
                  <View key={l} style={{ width: '48.5%', backgroundColor: th.card, borderRadius: 14, borderWidth: 1, borderColor: th.line, padding: 12, gap: 2 }}>
                    <Text style={{ fontSize: 20, fontWeight: '800', color: th.text }}>{v}</Text>
                    <Text variant="label" style={{ fontSize: 13 }}>{l}</Text>
                    <Text variant="small" style={{ fontSize: 11 }}>{h}</Text>
                  </View>
                ))}
              </View>
            </Section>

            {/* Tips that apply now */}
            {tips.length > 0 && (
              <Section title={t('Get more work')}>
                <Card>
                  {tips.slice(0, 3).map((x, i) => (
                    <Pressable key={i} onPress={x.go} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: th.line }}>
                      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: th.sunSoft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 16 }}>{x.icon}</Text></View>
                      <Text style={{ flex: 1, fontSize: 14, color: th.text }}>{x.text}</Text>
                      <Text style={{ color: th.brand }}>›</Text>
                    </Pressable>
                  ))}
                </Card>
              </Section>
            )}

            {/* Quick actions */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {actions.map(([icon, label, go]) => (
                <Pressable key={label} onPress={go} accessibilityRole="button" accessibilityLabel={label}
                  style={{ width: '31.8%', alignItems: 'center', gap: 6, paddingVertical: 14, backgroundColor: th.card, borderRadius: 14, borderWidth: 1, borderColor: th.line }}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: th.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 18 }}>{icon}</Text></View>
                  <Text variant="small" style={{ textAlign: 'center', fontSize: 12, color: th.text }} numberOfLines={1}>{label}</Text>
                </Pressable>
              ))}
            </View>

            {/* Latest review */}
            {d.latestReview && (
              <Section title={t('Latest review')}>
                <Card>
                  <Row style={{ justifyContent: 'space-between' }}><Text variant="label">{d.latestReview.customerName}</Text><Text style={{ color: th.star }}>{'★'.repeat(d.latestReview.overall)}<Text style={{ color: th.line }}>{'★'.repeat(5 - d.latestReview.overall)}</Text></Text></Row>
                  <Text style={{ fontStyle: d.latestReview.text ? 'normal' : 'italic', color: d.latestReview.text ? th.text : th.muted }}>{d.latestReview.text ? `“${d.latestReview.text}”` : t('Rated without a comment.')}</Text>
                  <Text variant="small">{timeAgo(d.latestReview.createdAt, intl)}</Text>
                  {!d.latestReview.answered && reply === null && <Button small variant="outline" title={`💬 ${t('Reply publicly')}`} onPress={() => setReply('')} />}
                  {reply !== null && (
                    <>
                      <Input multiline value={reply} onChangeText={setReply} placeholder={t('Thank the customer or add a short note…')} maxLength={2000} accessibilityLabel={t('Reply publicly')} style={{ minHeight: 80 }} />
                      <Row><Button small title={t('Publish reply')} onPress={sendReply} loading={busy} disabled={(reply?.trim().length ?? 0) < 2} /><Button small variant="ghost" title={t('Cancel')} onPress={() => setReply(null)} /></Row>
                    </>
                  )}
                </Card>
              </Section>
            )}
          </>
        )}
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

/** "Other service" as a search box at the top of the list: type any service, even one not listed. */
function OtherServiceSearch() {
  const { t } = useT();
  const th = useTheme();
  const [q, setQ] = useState('');
  const go = () => router.push({ pathname: '/search', params: { category: 'other', ...(q.trim() ? { q: q.trim() } : {}) } });
  return (
    <Card style={{ borderColor: th.brand, borderWidth: 1.5 }}>
      <Text variant="h2">🔎 {t('Other service')}</Text>
      <Text variant="small">{t('Can’t find it in the list? Type what you need.')}</Text>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <Input value={q} onChangeText={setQ} placeholder={t('e.g. piano tuning, bike repair, chimney sweep')} returnKeyType="search" onSubmitEditing={go} accessibilityLabel={t('Other service')} />
        </View>
        <Button title={t('Search')} onPress={go} />
      </Row>
    </Card>
  );
}
