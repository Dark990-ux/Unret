import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { CategorySelect, CitySelect, ProCard } from '@/components/domain';
import { Button, Chip, Empty, Input, Loader, Row, Screen, Segmented, Text } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Search() {
  const { t, locale } = useT();
  const params = useLocalSearchParams<{ category?: string; saved?: string; q?: string }>();
  const [f, setF] = useState({ category: params.category ?? '', city: '', q: params.q ?? '', sort: 'relevance', verified: '' });
  const [query, setQuery] = useState(f);
  // Results follow the words as you type (a short pause first, so not every letter starts a search).
  useEffect(() => {
    if (f.q === query.q) return;
    const id = setTimeout(() => setQuery((cur) => ({ ...cur, q: f.q })), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.q]);
  // "Other service": any service at all — the words typed decide who appears.
  const anyService = f.category === 'other' || f.category === 'other-services';
  const saved = params.saved === '1';
  const res = useApi<{ items: any[]; total: number }>(saved ? null : '/professionals', { ...query, pageSize: 30, locale });
  const savedList = useApi<any[]>(saved ? '/users/me/saved' : null);

  if (saved) {
    return (
      <Screen onRefresh={savedList.refresh} refreshing={savedList.refreshing}>
        <Text variant="title">{t('Saved professionals')}</Text>
        {savedList.loading ? <Loader /> : !savedList.data?.length ? <Empty title={t('No saved professionals')} text={t('Tap “Save” on a profile to keep it here.')} /> :
          savedList.data.map((p) => <ProCard key={p.professionalId} p={{ ...p, id: p.professionalId, displayName: p.name, badges: { identity: false, business: false, qualifications: [], additional: false } }} onPress={() => router.push(`/pros/${p.professionalId}`)} />)}
      </Screen>
    );
  }
  const set = (patch: Partial<typeof f>) => { const n = { ...f, ...patch }; setF(n); setQuery(n); };
  const results = (
    <>
      <Text variant="small">{res.data ? t('{n} professionals found', { n: res.data.total }) : ' '}{anyService && !query.q ? ` · ${t('Type what you need to narrow the list.')}` : ''}</Text>
      {res.loading && !res.data ? <Loader /> : !res.data?.items.length ? (
        <Empty title={t('No professionals match your search')} text={anyService ? t('Try other words, or post a request: professionals who do this will contact you.') : t('Try a nearby city or broader category, or post a request and let professionals contact you.')} action={<Button title={t('Post a request')} onPress={() => router.push('/requests/new')} />} />
      ) : res.data.items.map((p) => <ProCard key={p.id} p={p} onPress={() => router.push(`/pros/${p.id}`)} />)}
    </>
  );
  if (anyService) {
    return (
      <Screen onRefresh={res.refresh} refreshing={res.refreshing}>
        <Stack.Screen options={{ title: t('Other service') }} />
        <View style={{ gap: 4 }}>
          <Text variant="title">🔎 {t('What do you need?')}</Text>
          <Text variant="small">{t('Not in the list? Write it in your own words and we search every professional on UNRET.')}</Text>
        </View>
        <Input value={f.q} onChangeText={(q) => setF({ ...f, q })} placeholder={t('e.g. piano tuning, bike repair, chimney sweep')} autoFocus returnKeyType="search" onSubmitEditing={() => setQuery(f)} accessibilityLabel={t('What do you need?')} clearButtonMode="while-editing" />
        <Row gap={6}>
          {[t('Piano tuning'), t('Chimney sweep'), t('Bike repair'), t('Upholstery'), t('Knife sharpening'), t('Event decorations')].map((s) => <Chip key={s} label={s} selected={f.q === s} onPress={() => set({ q: s })} />)}
        </Row>
        <CitySelect value={f.city} onChange={(city) => set({ city })} allowEmpty />
        {results}
        <Text variant="small" style={{ textAlign: 'center' }} onPress={() => set({ category: '' })}>{t('Prefer to browse? See all services')} ›</Text>
      </Screen>
    );
  }
  return (
    <Screen onRefresh={res.refresh} refreshing={res.refreshing}>
      <CategorySelect value={f.category} onChange={(category) => { const n = { ...f, category }; setF(n); setQuery(n); }} bySlug placeholder={t('All services')} />
      <CitySelect value={f.city} onChange={(city) => { const n = { ...f, city }; setF(n); setQuery(n); }} allowEmpty />
      <Row style={{ flexWrap: 'nowrap' }}>
        <Input value={f.q} onChangeText={(q) => setF({ ...f, q })} placeholder={t('Name or keyword')} style={{ flex: 1 }} returnKeyType="search" onSubmitEditing={() => setQuery(f)} accessibilityLabel={t('Name or keyword')} />
        <Button title={t('Search')} onPress={() => setQuery(f)} />
      </Row>
      <Segmented value={f.sort} onChange={(sort) => { const n = { ...f, sort }; setF(n); setQuery(n); }}
        items={[{ value: 'relevance', label: t('Best match') }, { value: 'rating', label: t('Rating') }, { value: 'distance', label: t('Distance') }, { value: 'price', label: t('Price') }]} />
      <Segmented value={f.verified} onChange={(verified) => { const n = { ...f, verified }; setF(n); setQuery(n); }}
        items={[{ value: '', label: t('Any') }, { value: 'identity', label: t('Identity verified') }, { value: 'qualification', label: t('Qualification verified') }]} />
      <Text variant="small">{t('Ranked by relevance, distance, availability, reliability and rating. Professionals with a paid plan are shown higher and marked Promoted.')}</Text>
      {results}
    </Screen>
  );
}
