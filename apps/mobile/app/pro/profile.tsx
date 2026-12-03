import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, Switch, View } from 'react-native';
import { CategorySelect, CitySelect, useCategories, useUploader } from '@/components/domain';
import { useTheme } from '@/components/theme';
import { Alert, Avatar, Button, Card, Chip, Field, Input, Loader, Row, Screen, Section, Sheet, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { durationLabel, majorToMinor } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

const LANGS: [string, string][] = [['ro', 'Română'], ['en', 'English'], ['hu', 'Magyar'], ['de', 'Deutsch'], ['fr', 'Français'], ['it', 'Italiano'], ['es', 'Español'], ['ru', 'Русский'], ['uk', 'Українська']];
const RADII = [5, 10, 20, 30, 50, 75, 100, 150];
type Msg = { tone: 'green' | 'red'; text: string } | null;

/** Professionals edit their public profile from the phone: photo, details, services and prices, portfolio. */
export default function ProfileEditor() {
  const th = useTheme();
  const { t } = useT();
  const { reload: reloadMe } = useAuth();
  const { data: p, setData, refresh, refreshing } = useApi<any>('/professionals/me');
  const { tree } = useCategories();
  const flat = tree.flatMap((g) => g.children);
  const avatarUp = useUploader('avatar');
  const photoUp = useUploader('portfolio');
  const [f, setF] = useState<any>(null);
  const [services, setServices] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, Msg>>({});
  const [draft, setDraft] = useState<{ key: string; url: string; title: string } | null>(null);
  const [adding, setAdding] = useState('');

  const load = (x: any) => {
    setF({ businessName: x.businessName ?? '', headline: x.headline ?? '', biography: x.biography ?? '', experienceYears: x.experienceYears != null ? String(x.experienceYears) : '', languages: x.languages ?? [], city: x.city ?? '', baseLat: x.baseLat, baseLng: x.baseLng, serviceRadiusKm: x.serviceRadiusKm ?? 20, remoteAvailable: !!x.remoteAvailable });
    setServices(x.services.map((s: any) => ({ categoryId: s.categoryId, description: s.description ?? '', pricingType: s.pricingType, price: s.indicativePriceMinor != null ? String(s.indicativePriceMinor / 100) : '', isPrimary: s.isPrimary, customName: s.customName ?? '', instantBook: !!s.instantBook, durationMinutes: s.durationMinutes ?? 60 })));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (p) load(p); }, [p?.id]);
  if (!p || !f) return <Loader />;

  const say = (part: string, m: Msg) => setMsg((x) => ({ ...x, [part]: m }));
  const run = async (part: string, fn: () => Promise<void>, ok: string) => {
    setBusy(part); say(part, null);
    try { await fn(); say(part, { tone: 'green', text: ok }); } catch (e) { say(part, { tone: 'red', text: (e as Error).message }); } finally { setBusy(null); }
  };

  const saveProfile = () => run('profile', async () => {
    const x = await api('/professionals/me', { method: 'PATCH', body: {
      businessName: f.businessName.trim() || undefined, headline: f.headline.trim(), biography: f.biography.trim(),
      experienceYears: f.experienceYears === '' ? undefined : Number(f.experienceYears), languages: f.languages,
      city: f.city, baseLat: f.baseLat, baseLng: f.baseLng, serviceRadiusKm: Number(f.serviceRadiusKm), remoteAvailable: f.remoteAvailable,
    } });
    setData(x); await reloadMe();
  }, t('Profile saved.'));

  const saveServices = () => run('services', async () => {
    const x = await api('/professionals/me/services', { method: 'PUT', body: { services: services.map((s) => ({ categoryId: s.categoryId, description: s.description.trim() || undefined, pricingType: s.pricingType, indicativePriceMinor: s.pricingType !== 'ON_REQUEST' && s.price ? majorToMinor(s.price) : undefined, isPrimary: s.isPrimary, customName: s.customName?.trim() || undefined, instantBook: s.pricingType === 'FIXED' && !!s.price && !!s.instantBook, durationMinutes: s.durationMinutes ?? 60 })) } });
    setData(x); load(x);
  }, t('Services saved.'));

  const changePhoto = async () => {
    const u = await avatarUp.pickImage();
    if (!u) return;
    await run('photo', async () => { await api('/users/me', { method: 'PATCH', body: { avatarKey: u.key } }); setData(await api('/professionals/me')); await reloadMe(); }, t('Photo updated.'));
  };
  const addPhoto = async () => {
    const u = await photoUp.pickImage();
    if (u) setDraft({ key: u.key, url: u.url, title: '' });
  };
  const setSvc = (i: number, patch: object) => setServices(services.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const bioShort = f.biography.trim().length < 50;
  const c = p.completeness;

  return (
    <Screen onRefresh={() => { refresh(); }} refreshing={refreshing}>
      {/* Not in public search yet: say why, so nobody wonders where their customers went. */}
      {p.visibility === 'LIMITED' && <Alert tone="amber">{t('Customers cannot find you in search yet. You still receive matching requests. Complete the items below to appear in search.')}</Alert>}
      {p.visibility === 'HIDDEN' && <Alert>{t('Your profile is hidden: you do not receive requests and nobody can find you. Complete the required items below.')}</Alert>}
      {/* How complete the profile is, and what is still missing. */}
      {c && c.percent < 100 && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}><Text variant="label">{t('Profile {n}% complete', { n: c.percent })}</Text></Row>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: th.sunk, overflow: 'hidden' }}><View style={{ width: `${c.percent}%`, height: 6, backgroundColor: th.brand }} /></View>
          {c.checks.filter((x: any) => !x.done).map((x: any) => <Text key={x.key} variant="small">○ {t(x.label)}{x.essential ? ` (${t('Required')})` : ''}</Text>)}
        </Card>
      )}

      <Card>
        <Row style={{ flexWrap: 'nowrap', gap: 14 }}>
          <Avatar name={p.displayName} url={p.avatarUrl} size={72} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text variant="h2" numberOfLines={1}>{p.displayName}</Text>
            <Button small variant="outline" title={`📷 ${t('Change photo or logo')}`} onPress={changePhoto} loading={avatarUp.busy || busy === 'photo'} />
          </View>
        </Row>
        {avatarUp.error && <Alert>{avatarUp.error}</Alert>}
        {msg.photo && <Alert tone={msg.photo.tone}>{msg.photo.text}</Alert>}
        <Button small variant="ghost" title={`👁 ${t('See my public profile')}`} onPress={() => router.push(`/pros/${p.id}`)} />
      </Card>

      <Section title={t('Public profile')}>
        <Card>
          <Field label={t('Display / business name')}><Input value={f.businessName} onChangeText={(businessName) => setF({ ...f, businessName })} maxLength={120} accessibilityLabel={t('Display / business name')} /></Field>
          <Field label={t('Headline')} hint={t('One line that tells customers what you do best.')}><Input value={f.headline} onChangeText={(headline) => setF({ ...f, headline })} maxLength={160} accessibilityLabel={t('Headline')} /></Field>
          <Field label={t('Description')} hint={bioShort ? t('At least 50 characters ({n} so far).', { n: f.biography.trim().length }) : t('Your services, experience, how you work.')}>
            <Input multiline value={f.biography} onChangeText={(biography) => setF({ ...f, biography })} maxLength={3000} accessibilityLabel={t('Description')} />
          </Field>
          <Field label={t('Years of experience')}><Input value={f.experienceYears} onChangeText={(v) => setF({ ...f, experienceYears: v.replace(/[^0-9]/g, '').slice(0, 2) })} keyboardType="number-pad" accessibilityLabel={t('Years of experience')} style={{ maxWidth: 120 }} /></Field>
          <Field label={t('Languages you speak')}>
            <Row gap={6}>{LANGS.map(([code, name]) => <Chip key={code} label={name} selected={f.languages.includes(code)} onPress={() => setF({ ...f, languages: f.languages.includes(code) ? f.languages.filter((x: string) => x !== code) : [...f.languages, code] })} />)}</Row>
          </Field>
          <Field label={t('Base city')}><CitySelect label={t('Base city')} value={f.city} onChange={(city, lat, lng) => setF({ ...f, city, baseLat: lat ?? f.baseLat, baseLng: lng ?? f.baseLng })} /></Field>
          <Field label={t('How far you travel: {n} km', { n: f.serviceRadiusKm })}>
            <Row gap={6}>{RADII.map((r) => <Chip key={r} label={`${r} km`} selected={Number(f.serviceRadiusKm) === r} onPress={() => setF({ ...f, serviceRadiusKm: r })} />)}</Row>
          </Field>
          <Pressable onPress={() => setF({ ...f, remoteAvailable: !f.remoteAvailable })} accessibilityRole="checkbox" accessibilityState={{ checked: f.remoteAvailable }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
            <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: th.brand, backgroundColor: f.remoteAvailable ? th.brand : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{f.remoteAvailable && <Text style={{ color: th.onBrand, fontSize: 13, fontWeight: '700' }}>✓</Text>}</View>
            <Text style={{ flex: 1 }}>{t('I also offer services remotely / online')}</Text>
          </Pressable>
          {msg.profile && <Alert tone={msg.profile.tone}>{msg.profile.text}</Alert>}
          <Button title={t('Save profile')} onPress={saveProfile} loading={busy === 'profile'} />
        </Card>
      </Section>

      <Section title={t('Services and indicative prices')}>
        {services.map((s, i) => {
          const cat = flat.find((x) => x.id === s.categoryId);
          const other = cat?.slug === 'other';
          return (
            <Card key={s.categoryId}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Text variant="label" style={{ flex: 1 }} numberOfLines={2}>{cat?.icon ?? ''} {(other && s.customName) || cat?.name || '…'}{s.isPrimary ? `  · ${t('main service')}` : ''}</Text>
                {services.length > 1 && <Pressable onPress={() => { const rest = services.filter((_, j) => j !== i); setServices(rest.some((x) => x.isPrimary) ? rest : rest.map((x, j) => ({ ...x, isPrimary: j === 0 }))); }} accessibilityRole="button" accessibilityLabel={t('Remove')} hitSlop={10}><Text style={{ color: th.danger, fontSize: 18 }}>🗑</Text></Pressable>}
              </Row>
              {other && <Input value={s.customName} onChangeText={(customName) => setSvc(i, { customName })} placeholder={t('What exactly do you offer?')} maxLength={80} accessibilityLabel={t('What exactly do you offer?')} />}
              <Row gap={6}>{([['FIXED', t('Fixed price')], ['HOURLY', t('Per hour')], ['ESTIMATE', t('Starting from')], ['ON_REQUEST', t('On request')]] as const).map(([v, l]) => <Chip key={v} label={l} selected={s.pricingType === v} onPress={() => setSvc(i, { pricingType: v })} />)}</Row>
              {s.pricingType !== 'ON_REQUEST' && (
                <Row style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
                  <Input value={s.price} onChangeText={(v) => setSvc(i, { price: v.replace(/[^0-9.,]/g, '') })} keyboardType="decimal-pad" placeholder="0" style={{ flex: 1 }} accessibilityLabel={t('Price (RON)')} />
                  <Text variant="small">RON{s.pricingType === 'HOURLY' ? ` / ${t('hour')}` : ''}</Text>
                </Row>
              )}
              {s.pricingType === 'FIXED' && (
                <View style={{ gap: 8, padding: 10, borderRadius: 12, backgroundColor: th.sunSoft }}>
                  <Pressable onPress={() => setSvc(i, { instantBook: !s.instantBook })} accessibilityRole="switch" accessibilityLabel={t('Book now: customers book a free time at this price, without waiting for offers')} accessibilityState={{ checked: !!s.instantBook }} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    <Switch importantForAccessibility="no-hide-descendants" accessibilityElementsHidden value={!!s.instantBook} onValueChange={(v) => setSvc(i, { instantBook: v })} />
                    <Text style={{ flex: 1, color: th.onSun, fontSize: 14 }}>⚡ {t('Book now: customers book a free time at this price, without waiting for offers')}</Text>
                  </Pressable>
                  {s.instantBook && (
                    <>
                      <Text variant="small" style={{ color: th.onSun }}>{t('The job takes about')}</Text>
                      <Row gap={6}>{[30, 60, 90, 120, 180, 240, 360, 480].map((m) => <Chip key={m} label={durationLabel(m, t)} selected={(s.durationMinutes ?? 60) === m} onPress={() => setSvc(i, { durationMinutes: m })} />)}</Row>
                      <Text variant="small" style={{ color: th.onSun }}>{t('Only times inside your working hours and not already booked are offered, at least 3 hours ahead. You get a notification for each booking.')}</Text>
                      {!s.price && <Text variant="small" style={{ color: th.danger }}>{t('Add a price to switch on Book now.')}</Text>}
                    </>
                  )}
                </View>
              )}
              <Input value={s.description} onChangeText={(description) => setSvc(i, { description })} placeholder={t('Short description (optional)')} maxLength={300} accessibilityLabel={t('Short description (optional)')} />
              {!s.isPrimary && <Button small variant="ghost" title={`★ ${t('Make it my main service')}`} onPress={() => setServices(services.map((x, j) => ({ ...x, isPrimary: i === j })))} />}
            </Card>
          );
        })}
        <CategorySelect value={adding} placeholder={`＋ ${t('Add a service')}`} onChange={(id) => { if (!services.some((s) => s.categoryId === id)) setServices([...services, { categoryId: id, description: '', pricingType: 'ON_REQUEST', price: '', isPrimary: services.length === 0, customName: '', instantBook: false, durationMinutes: 60 }]); setAdding(''); }} />
        {msg.services && <Alert tone={msg.services.tone}>{msg.services.text}</Alert>}
        <Button title={t('Save services')} onPress={saveServices} loading={busy === 'services'} disabled={!services.length || services.some((s) => flat.find((x) => x.id === s.categoryId)?.slug === 'other' && s.customName.trim().length < 3)} />
      </Section>

      <Section title={t('Portfolio')} action={<Button small variant="outline" title={`＋ ${t('Add photo')}`} onPress={addPhoto} loading={photoUp.busy} />}>
        {photoUp.error && <Alert>{photoUp.error}</Alert>}
        {!p.portfolio.length ? <Text variant="small">{t('Show photos of your best work. Profiles with photos get more requests.')}</Text> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {p.portfolio.map((it: any) => (
              <View key={it.id} style={{ width: '47%', borderRadius: 12, overflow: 'hidden', backgroundColor: th.sunk }}>
                <Image source={{ uri: it.url }} style={{ width: '100%', aspectRatio: 1 }} accessibilityLabel={it.title} />
                <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', padding: 6 }}>
                  <Text variant="small" numberOfLines={1} style={{ flex: 1 }}>{it.title}</Text>
                  <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={`${t('Remove')} ${it.title}`} onPress={async () => { await api(`/professionals/me/portfolio/${it.id}`, { method: 'DELETE' }); setData({ ...p, portfolio: p.portfolio.filter((x: any) => x.id !== it.id) }); }}><Text style={{ color: th.danger }}>🗑</Text></Pressable>
                </Row>
              </View>
            ))}
          </View>
        )}
      </Section>

      <Sheet open={!!draft} onClose={() => setDraft(null)} title={t('Add to portfolio')}>
        {draft && (
          <View style={{ gap: 12 }}>
            <Image source={{ uri: draft.url }} style={{ width: '100%', height: 220, borderRadius: 12 }} resizeMode="cover" />
            <Field label={t('Title')} required><Input value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} placeholder={t('e.g. Bathroom renovation, Cluj')} maxLength={120} autoFocus accessibilityLabel={t('Title')} /></Field>
            <Button title={t('Add')} disabled={!draft.title.trim()} loading={busy === 'portfolio'} onPress={() => run('portfolio', async () => { const item = await api('/professionals/me/portfolio', { body: { title: draft.title.trim(), fileKey: draft.key } }); setData({ ...p, portfolio: [item, ...p.portfolio] }); setDraft(null); }, t('Photo added.'))} />
          </View>
        )}
      </Sheet>
    </Screen>
  );
}
