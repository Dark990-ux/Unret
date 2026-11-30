import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AvailabilityCalendar } from '@/components/calendar';
import { PriceHint, VerificationBadges } from '@/components/domain';
import { AvailabilityAlertButton } from '@/components/notify';
import { PlanBadge } from '@/components/plans';
import { hero, useTheme } from '@/components/theme';
import { Avatar, Badge, Button, Card, Empty, Loader, Row, Screen, Section, Stars, Text } from '@/components/ui';
import { absUrl, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { openChat } from '@/lib/chat';
import { date, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type Tab = 'overview' | 'services' | 'photos' | 'reviews';

/** "Open now · until 19:00" / "Closed · opens Mon 08:00", from the weekly working hours (phone's local time). */
function openState(hours: { weekday: number; startTime: string; endTime: string }[], t: (s: string, v?: Record<string, string | number>) => string) {
  if (!hours.length) return null;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const today = hours.filter((h) => h.weekday === now.getDay());
  const open = today.find((h) => h.startTime <= hm && hm < h.endTime);
  if (open) return { open: true, text: t('Open now · until {time}', { time: open.endTime }) };
  const later = today.filter((h) => h.startTime > hm).sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  if (later) return { open: false, text: t('Closed now · opens at {time}', { time: later.startTime }) };
  for (let i = 1; i <= 7; i++) {
    const d = (now.getDay() + i) % 7;
    const first = hours.filter((h) => h.weekday === d).sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    if (first) return { open: false, text: t('Closed now · opens {day} {time}', { day: t(DAYS[d]), time: first.startTime }) };
  }
  return null;
}

/** "replies in about 2 hours" from the average response time. */
function replyTime(min: number | null | undefined, t: (s: string, v?: Record<string, string | number>) => string) {
  if (!min) return '—';
  if (min < 60) return t('{n} min', { n: Math.max(5, Math.round(min / 5) * 5) });
  if (min < 48 * 60) return t('{n} h', { n: Math.round(min / 60) });
  return t('{n} days', { n: Math.round(min / 1440) });
}

export default function ProProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const th = useTheme();
  const { t, locale, intl } = useT();
  const { me } = useAuth();
  const { width } = useWindowDimensions();
  const { data: p, loading, setData, error } = useApi<any>(`/professionals/${id}`, { locale });
  const [tab, setTab] = useState<Tab>('overview');
  const [viewer, setViewer] = useState<number | null>(null);
  const scroll = useRef<ScrollView>(null);
  const pager = useRef<ScrollView>(null);
  const goTo = (k: number) => { setViewer(k); pager.current?.scrollTo({ x: k * width, animated: true }); };
  if (loading) return <Loader />;
  if (!p) return <Screen><Empty title={error ?? t('Professional not found')} /></Screen>;

  const mine = (me as any)?.professional?.id === p.id;
  const primary = p.services.find((s: any) => s.isPrimary) ?? p.services[0];
  const s = p.stats;
  const open = openState(p.workingHours, t);
  const toggleSave = async () => { await api(`/users/me/saved/${id}`, { method: p.saved ? 'DELETE' : 'POST' }); setData({ ...p, saved: !p.saved }); };
  const instant = p.services.find((x: any) => x.instantBook && x.isPrimary) ?? p.services.find((x: any) => x.instantBook);
  const bookNow = (x: any) => (me ? router.push({ pathname: '/pros/book', params: { professionalId: p.id, categoryId: x.categoryId, name: p.displayName, service: x.categoryName, description: x.description ?? '', city: p.city ?? '' } }) : router.push('/(auth)/login'));
  const requestQuote = () => router.push({ pathname: '/requests/new', params: { category: primary?.categoryId ?? '', professionalId: p.id, professionalName: p.displayName } });
  // Star breakdown from the reviews shown on the profile.
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: p.reviews.filter((r: any) => Math.round(r.overall) === n).length }));
  const maxC = Math.max(1, ...dist.map((d) => d.c));
  const photoW = (width - 16 * 2 - 10) / 2;

  const facts: [string, string][] = [
    [s.ratingCount ? `★ ${s.ratingAvg.toFixed(1)}` : '—', s.ratingCount ? t('{n} reviews', { n: s.ratingCount }) : t('No reviews yet')],
    [String(s.completedJobs), t('jobs done')],
    [replyTime(s.avgResponseMinutes, t), t('to reply')],
    [p.experienceYears != null ? String(p.experienceYears) : '—', t('years experience')],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <Stack.Screen options={{ title: p.displayName }} />
      <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 110 }}>
        {/* Cover band + photo */}
        <View style={{ backgroundColor: hero.bg, height: 96, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -50, top: -70, width: 200, height: 200, borderRadius: 100, backgroundColor: '#5b5ff0', opacity: 0.55 }} />
          <View style={{ position: 'absolute', left: -40, bottom: -90, width: 160, height: 160, borderRadius: 80, backgroundColor: hero.deep, opacity: 0.6 }} />
          <View style={{ position: 'absolute', right: 24, top: 18, width: 26, height: 26, borderRadius: 13, backgroundColor: th.sun }} />
        </View>
        <View style={{ paddingHorizontal: 16, marginTop: -48, gap: 14 }}>
          <Card style={{ alignItems: 'center', gap: 6, paddingTop: 0 }}>
            <View style={{ marginTop: -44, borderRadius: 60, borderWidth: 4, borderColor: th.card }}>
              <Avatar name={p.displayName} url={absUrl(p.avatarUrl)} size={92} />
            </View>
            <Text variant="title" style={{ textAlign: 'center' }}>{p.displayName}</Text>
            <PlanBadge badge={p.planBadge} />
            {p.headline && <Text style={{ textAlign: 'center', color: th.soft }}>{p.headline}</Text>}
            <Pressable onPress={() => setTab('reviews')} accessibilityRole="button" accessibilityLabel={t('See reviews')}>
              {s.ratingCount ? <Row gap={4}><Stars value={s.ratingAvg} /><Text variant="label">{s.ratingAvg.toFixed(1)}</Text><Text variant="small" style={{ textDecorationLine: 'underline' }}>{t('{n} reviews', { n: s.ratingCount })}</Text></Row> : <Text variant="small">{t('No reviews yet')}</Text>}
            </Pressable>
            <Text variant="small" style={{ textAlign: 'center' }}>📍 {p.city} · {t('up to {n} km', { n: p.serviceRadiusKm })}{p.remoteAvailable ? ` · ${t('also online')}` : ''}</Text>
            {open && <Text variant="small" style={{ color: open.open ? '#15803d' : th.muted, fontWeight: '600' }}>{open.open ? '● ' : '○ '}{open.text}</Text>}
            <VerificationBadges badges={p.badges} />
            <Row gap={6} style={{ justifyContent: 'center' }}>{p.emergencyAvailable && <Badge tone="amber">⚡ {t('Emergency availability')}</Badge>}{!p.acceptingRequests && <Badge tone="amber">{t('Not taking new requests at the moment')}</Badge>}</Row>
          </Card>

          {/* Quick facts */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {facts.map(([v, l]) => (
              <View key={l} style={{ flex: 1, backgroundColor: th.card, borderRadius: 14, borderWidth: 1, borderColor: th.line, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', gap: 2 }}>
                <Text variant="label" numberOfLines={1}>{v}</Text>
                <Text variant="small" numberOfLines={2} style={{ textAlign: 'center', fontSize: 11 }}>{l}</Text>
              </View>
            ))}
          </View>

          {/* Tabs: four equal columns, so all of them fit on a phone */}
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: th.line }}>
            {([['overview', t('Overview'), null], ['services', t('Services'), p.services.length], ['photos', t('Photos'), p.portfolio.length], ['reviews', t('Reviews'), s.ratingCount]] as const).map(([v, label, n]) => {
              const on = tab === v;
              return (
                <Pressable key={v} onPress={() => setTab(v)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 3, borderBottomColor: on ? th.brand : 'transparent', marginBottom: -1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: on ? th.brand : th.muted }}>{label}</Text>
                  {n != null && <Text style={{ fontSize: 11, color: on ? th.brand : th.muted }}>{n}</Text>}
                </Pressable>
              );
            })}
          </View>

          {tab === 'overview' && (
            <>
              {p.biography && <Section title={t('About')}><Card><Text style={{ lineHeight: 22 }}>{p.biography}</Text>{p.languages?.length > 0 && <Text variant="small">🗣 {p.languages.map((l: string) => l.toUpperCase()).join(' · ')}</Text>}</Card></Section>}
              {p.portfolio.length > 0 && (
                <Section title={t('Recent work')} action={<Text color={th.brand} onPress={() => setTab('photos')}>{t('See all')}</Text>}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                    {p.portfolio.slice(0, 6).map((i: any, k: number) => (
                      <Pressable key={i.id} onPress={() => setViewer(k)} accessibilityRole="imagebutton" accessibilityLabel={i.title}>
                        <Image source={{ uri: absUrl(i.url)! }} style={{ width: 140, height: 140, borderRadius: 12, backgroundColor: th.sunk }} />
                      </Pressable>
                    ))}
                  </ScrollView>
                </Section>
              )}
              <AvailabilityAlertButton professionalId={p.id} name={p.displayName} />
              <Section title={t('Availability')}>
                <Card>
                  <AvailabilityCalendar professionalId={p.id} professionalName={p.displayName} acceptingRequests={p.acceptingRequests}
                    services={p.services.map((x: any) => ({ categoryId: x.categoryId, categoryName: x.categoryName }))} />
                </Card>
              </Section>
              {p.workingHours.length > 0 && (
                <Section title={t('Working hours')}>
                  <Card>
                    {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                      const sl = p.workingHours.filter((h: any) => h.weekday === d);
                      const today = d === new Date().getDay();
                      return (
                        <Row key={d} style={{ justifyContent: 'space-between', paddingVertical: 2 }}>
                          <Text variant={today ? 'label' : 'small'}>{t(DAYS[d])}{today ? ` · ${t('today')}` : ''}</Text>
                          <Text variant={today ? 'label' : undefined} style={{ color: sl.length ? th.text : th.muted }}>{sl.length ? sl.map((x: any) => `${x.startTime}–${x.endTime}`).join(', ') : t('Closed')}</Text>
                        </Row>
                      );
                    })}
                  </Card>
                </Section>
              )}
              <Text variant="small" style={{ textAlign: 'center' }}>{t('Member since {date}', { date: date(s.memberSince, intl) })}</Text>
            </>
          )}

          {tab === 'services' && (
            <>
              {p.services.map((x: any) => (
                <Card key={x.categoryId}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="label">{x.categoryName}</Text>
                      {x.isPrimary && <Text variant="small" style={{ color: th.brand }}>★ {t('Main service')}</Text>}
                    </View>
                    <PriceHint minor={x.indicativePriceMinor} type={x.pricingType} currency={x.currency} />
                  </Row>
                  {x.description && <Text variant="small">{x.description}</Text>}
                  {x.instantBook && !mine && <Button small title={`⚡ ${t('Book now')} – ${money(x.indicativePriceMinor, x.currency, intl)}`} onPress={() => bookNow(x)} />}
                  <Button small variant="outline" title={t('Ask for a quote for this')} onPress={() => router.push({ pathname: '/requests/new', params: { category: x.categoryId, professionalId: p.id, professionalName: p.displayName } })} />
                </Card>
              ))}
              <Text variant="small">{t('Indicative prices. The final price is agreed in the offer for your specific request.')}</Text>
            </>
          )}

          {tab === 'photos' && (
            !p.portfolio.length ? <Empty title={t('No photos yet')} text={t('This professional has not added photos of their work yet.')} /> : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {p.portfolio.map((i: any, k: number) => (
                  <Pressable key={i.id} onPress={() => setViewer(k)} accessibilityRole="imagebutton" accessibilityLabel={i.title} style={{ width: photoW, gap: 4 }}>
                    <View>
                      <Image source={{ uri: absUrl(i.url)! }} style={{ width: photoW, height: photoW, borderRadius: 12, backgroundColor: th.sunk }} />
                      {i.beforeUrl && <Text style={{ position: 'absolute', left: 6, top: 6, backgroundColor: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' }}>{t('Before')} / {t('After')}</Text>}
                    </View>
                    <Text variant="small" numberOfLines={1}>{i.title}</Text>
                  </Pressable>
                ))}
              </View>
            )
          )}

          {tab === 'reviews' && (
            <>
              {s.ratingCount > 0 && (
                <Card>
                  <Row style={{ flexWrap: 'nowrap', gap: 16, alignItems: 'center' }}>
                    <View style={{ alignItems: 'center', width: 86 }}>
                      <Text style={{ fontSize: 40, fontWeight: '800', color: th.text }}>{s.ratingAvg.toFixed(1)}</Text>
                      <Stars value={s.ratingAvg} />
                      <Text variant="small">{t('{n} reviews', { n: s.ratingCount })}</Text>
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      {dist.map((d) => (
                        <Row key={d.n} style={{ flexWrap: 'nowrap', gap: 6, alignItems: 'center' }}>
                          <Text variant="small" style={{ width: 22 }}>{d.n}★</Text>
                          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: th.sunk, overflow: 'hidden' }}><View style={{ width: `${(d.c / maxC) * 100}%`, height: 8, backgroundColor: th.star }} /></View>
                          <Text variant="small" style={{ width: 18, textAlign: 'right' }}>{d.c}</Text>
                        </Row>
                      ))}
                    </View>
                  </Row>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {([['Quality', s.quality], ['Communication', s.communication], ['Punctuality', s.punctuality]] as const).map(([l, v]) => (
                      <View key={l} style={{ flex: 1, backgroundColor: th.sunk, borderRadius: 10, padding: 8, alignItems: 'center' }}>
                        <Text variant="label">{v ? v.toFixed(1) : '—'}</Text>
                        <Text variant="small" style={{ fontSize: 11 }}>{t(l)}</Text>
                      </View>
                    ))}
                  </View>
                </Card>
              )}
              <Text variant="small">✓ {t('Only customers with a completed job can leave a verified review.')}</Text>
              {!p.reviews.length ? <Empty title={t('No reviews yet')} /> : p.reviews.map((r: any) => (
                <Card key={r.id}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={8}><Avatar name={r.customerName} size={32} /><View><Text variant="label">{r.customerName}</Text><Text variant="small">{r.serviceName} · {date(r.createdAt, intl)}</Text></View></Row>
                    <Stars value={r.overall} />
                  </Row>
                  {r.isVerifiedJob && <Badge tone="green">✓ {t('Verified job')}</Badge>}
                  {r.text && <Text style={{ lineHeight: 21 }}>{r.text}</Text>}
                  {r.professionalResponse && (
                    <View style={{ borderLeftWidth: 3, borderLeftColor: th.brand, paddingLeft: 10, gap: 2 }}>
                      <Text variant="small" style={{ fontWeight: '700' }}>{t('Reply from {name}', { name: p.displayName })}</Text>
                      <Text variant="small">{r.professionalResponse}</Text>
                    </View>
                  )}
                </Card>
              ))}
            </>
          )}
        </View>
      </ScrollView>

      {/* Always-visible action bar */}
      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: th.card, borderTopWidth: 1, borderTopColor: th.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 }}>
          {mine ? (
            <Button title={`✏️ ${t('Edit my profile')}`} onPress={() => router.push('/pro/profile')} style={{ flex: 1 }} />
          ) : (
            <>
              <View style={{ flex: 1 }}>
                {primary ? <PriceHint minor={primary.indicativePriceMinor} type={primary.pricingType} currency={primary.currency} /> : null}
                <Text variant="small" numberOfLines={1}>{primary?.categoryName ?? ''}</Text>
              </View>
              <Pressable onPress={toggleSave} accessibilityRole="button" accessibilityLabel={p.saved ? t('Saved') : t('Save')} hitSlop={6}
                style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: th.line, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 20, color: p.saved ? th.danger : th.muted }}>{p.saved ? '♥' : '♡'}</Text>
              </Pressable>
              <Pressable onPress={() => openChat({ professionalId: id })} accessibilityRole="button" accessibilityLabel={t('Message')} hitSlop={6}
                style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: th.line, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 18, color: th.brand }}>✉</Text>
              </Pressable>
              {instant ? <Button title={`⚡ ${t('Book now')}`} onPress={() => bookNow(instant)} /> : <Button title={t('Request a quote')} onPress={requestQuote} />}
            </>
          )}
        </View>
      </SafeAreaView>

      {/* Full-screen photos, swipe between them */}
      <Modal visible={viewer !== null} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' }}>
          <SafeAreaView edges={['top']}>
            <Row style={{ justifyContent: 'space-between', padding: 12 }}>
              <Text style={{ color: '#fff' }}>{viewer !== null ? `${viewer + 1} / ${p.portfolio.length}` : ''}</Text>
              <Pressable onPress={() => setViewer(null)} accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={12}><Text style={{ color: '#fff', fontSize: 26 }}>✕</Text></Pressable>
            </Row>
          </SafeAreaView>
          {viewer !== null && (
            <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: viewer * width, y: 0 }}
              // Open on the photo that was tapped (contentOffset alone is not applied everywhere).
              onLayout={() => pager.current?.scrollTo({ x: (viewer ?? 0) * width, animated: false })}
              onMomentumScrollEnd={(e) => setViewer(Math.round(e.nativeEvent.contentOffset.x / width))}>
              {p.portfolio.map((i: any) => (
                <View key={i.id} style={{ width, flex: 1, justifyContent: 'center', alignItems: 'center', padding: 8 }}>
                  {i.beforeUrl ? (
                    <View style={{ width: width - 16, gap: 6 }}>
                      {[[i.beforeUrl, t('Before')], [i.url, t('After')]].map(([u, l]) => (
                        <View key={l}>
                          <Image source={{ uri: absUrl(u)! }} style={{ width: width - 16, height: (width - 16) * 0.62 }} resizeMode="contain" accessibilityLabel={`${i.title} · ${l}`} />
                          <Text style={{ color: '#fff', fontSize: 12, textAlign: 'center' }}>{l}</Text>
                        </View>
                      ))}
                    </View>
                  ) : <Image source={{ uri: absUrl(i.url)! }} style={{ width: width - 16, height: width - 16 }} resizeMode="contain" accessibilityLabel={i.title} />}
                  <Text style={{ color: '#fff', marginTop: 12, textAlign: 'center' }}>{i.title}</Text>
                </View>
              ))}
            </ScrollView>
          )}
          {viewer !== null && p.portfolio.length > 1 && (
            <SafeAreaView edges={['bottom']}>
              <Row style={{ justifyContent: 'center', gap: 40, padding: 14 }}>
                <Pressable disabled={viewer === 0} onPress={() => goTo(viewer - 1)} accessibilityRole="button" accessibilityLabel={t('Previous photo')} hitSlop={12}><Text style={{ color: viewer === 0 ? '#555' : '#fff', fontSize: 34 }}>‹</Text></Pressable>
                <Pressable disabled={viewer === p.portfolio.length - 1} onPress={() => goTo(viewer + 1)} accessibilityRole="button" accessibilityLabel={t('Next photo')} hitSlop={12}><Text style={{ color: viewer === p.portfolio.length - 1 ? '#555' : '#fff', fontSize: 34 }}>›</Text></Pressable>
              </Row>
            </SafeAreaView>
          )}
        </View>
      </Modal>
    </View>
  );
}
