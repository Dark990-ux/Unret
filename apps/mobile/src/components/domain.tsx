import DateTimePicker from '@react-native-community/datetimepicker';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { citiesFor } from '@unret/shared';
import { absUrl, api, Purpose, upload } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { CalendarSheet } from './date-picker';
import { PlanBadge, PromotedLabel } from './plans';
import { Avatar, Badge, Button, Card, Input, Row, Select, Stars, Text } from './ui';
import { radius, useTheme } from './theme';
import { money } from '@/lib/format';

export interface CategoryNode { id: string; slug: string; name: string; otherNames?: string[]; icon: string | null; remoteAllowed: boolean; requiredVerifications: string[]; children: CategoryNode[] }
const cache: Record<string, CategoryNode[]> = {};

export function useCategories() {
  const { locale } = useT();
  const [tree, setTree] = useState<CategoryNode[]>(cache[locale] ?? []);
  useEffect(() => {
    if (cache[locale]) return setTree(cache[locale]);
    api<CategoryNode[]>('/categories', { query: { country: 'RO', locale } }).then((r) => { cache[locale] = r; setTree(r); }).catch(() => undefined);
  }, [locale]);
  const flat = useMemo(() => tree.flatMap((p) => p.children), [tree]);
  return { tree, flat };
}

export function CategorySelect({ value, onChange, bySlug, placeholder }: { value: string; onChange: (v: string) => void; bySlug?: boolean; placeholder?: string }) {
  const { tree } = useCategories();
  const { t } = useT();
  const options = tree.flatMap((p) => p.children.map((c) => ({ value: bySlug ? c.slug : c.id, label: `${c.icon ?? ''} ${c.name}`.trim(), group: p.name })));
  return <Select value={value} onChange={onChange} options={options} placeholder={placeholder ?? t('Choose a service')} label={t('Service')} />;
}

export function CitySelect({ value, onChange, allowEmpty, label }: { value: string; onChange: (city: string, lat?: number, lng?: number) => void; allowEmpty?: boolean; label?: string }) {
  const { t } = useT();
  const cities = citiesFor('RO');
  const options = [...(allowEmpty ? [{ value: '', label: t('Any city') }] : []), ...cities.map((c) => ({ value: c.name, label: c.name }))];
  return <Select value={value} label={label ?? t('City')} placeholder={allowEmpty ? t('Any city') : t('Choose a city')} options={options as any}
    onChange={(v) => { const c = cities.find((x) => x.name === v); onChange(v, c?.lat, c?.lng); }} />;
}

export interface Badges { identity: boolean; business: boolean; qualifications: { categoryId: string | null; name: string }[]; additional: boolean }

export function VerificationBadges({ badges, compact }: { badges: Badges; compact?: boolean }) {
  const { t } = useT();
  const items = [
    badges.identity && <Badge key="i" tone="green">✓ {t('Identity verified')}</Badge>,
    badges.business && <Badge key="b" tone="blue">✓ {t('Business verified')}</Badge>,
    ...badges.qualifications.map((q) => <Badge key={`q${q.categoryId}`} tone="violet">🎓 {compact ? t('Qualified') : t('Qualified: {name}', { name: q.name })}</Badge>),
    badges.additional && <Badge key="a">{t('Additional checks')}</Badge>,
  ].filter(Boolean);
  return items.length ? <Row gap={6}>{items}</Row> : null;
}

export function Rating({ avg, count }: { avg: number; count: number }) {
  const { t } = useT();
  if (!count) return <Text variant="small">{t('No reviews yet')}</Text>;
  return <Row gap={4}><Stars value={avg} /><Text variant="label">{avg.toFixed(1)}</Text><Text variant="small">({count})</Text></Row>;
}

export function PriceHint({ minor, type, currency }: { minor: number | null; type: string | null; currency: string | null }) {
  const { t, intl } = useT();
  if (minor == null) return <Text variant="small">{t('Price on request')}</Text>;
  return <Text variant="label">{type === 'ESTIMATE' ? `${t('from')} ` : ''}{money(minor, currency ?? 'RON', intl)}{type === 'HOURLY' ? t('/hour') : ''}</Text>;
}

export function ProCard({ p, onPress }: { p: any; onPress: () => void }) {
  const { t } = useT();
  return (
    <Card onPress={onPress}>
      <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }} gap={12}>
        <Avatar name={p.displayName} url={absUrl(p.avatarUrl)} size={52} />
        <View style={{ flex: 1, gap: 4 }}>
          <Row gap={6} style={{ flexWrap: 'nowrap' }}><Text variant="h2" numberOfLines={1} style={{ flexShrink: 1 }}>{p.displayName}</Text><PlanBadge badge={p.planBadge} /></Row>
          {p.promoted && <PromotedLabel />}
          <Text variant="small" numberOfLines={2}>{p.mainService}{p.headline ? ` · ${p.headline}` : ''}</Text>
          <Rating avg={p.ratingAvg} count={p.ratingCount} />
          <Row gap={10}>
            {p.city ? <Text variant="small">📍 {p.city}{p.distanceKm != null ? ` · ${p.distanceKm} km` : ''}</Text> : null}
            <PriceHint minor={p.indicativePriceMinor} type={p.pricingType} currency={p.currency} />
          </Row>
          {p.instantBook && <Badge tone="sun">⚡ {t('Book now')}</Badge>}
          {p.availability === 'available' && <Badge tone="green">{t('Available soon')}</Badge>}
          <VerificationBadges badges={p.badges} compact />
        </View>
      </Row>
    </Card>
  );
}

/** Date/time picker: native wheels/dialogs on iOS/Android, text entry on web. */
export function DateTimeField({ value, onChange, mode = 'datetime', placeholder }: { value: Date | null; onChange: (d: Date | null) => void; mode?: 'date' | 'datetime'; placeholder?: string }) {
  const th = useTheme();
  const { t, intl } = useT();
  const [show, setShow] = useState<null | 'date' | 'time'>(null);
  const label = value ? (mode === 'date' ? value.toLocaleDateString(intl) : dateTime(value, intl)) : placeholder ?? t('Choose');
  return (
    <View>
      <Row style={{ flexWrap: 'nowrap' }}>
        <Pressable onPress={() => setShow('date')} accessibilityRole="button" accessibilityLabel={label} testID="date-field" style={{ flex: 1, borderWidth: 1, borderColor: th.line, borderRadius: radius.md, minHeight: 46, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: th.card }}>
          <Text color={value ? th.text : th.muted}>📅 {label}</Text>
        </Pressable>
        {value && <Button small variant="ghost" title="✕" label={t('Clear')} onPress={() => onChange(null)} />}
      </Row>
      {Platform.OS === 'web' && <CalendarSheet visible={!!show} value={value} mode={mode} onClose={() => setShow(null)} onPick={onChange} />}
      {show && Platform.OS !== 'web' && (
        <DateTimePicker value={value ?? new Date()} mode={Platform.OS === 'ios' && mode === 'datetime' ? 'datetime' : show} minimumDate={new Date()} minuteInterval={15}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(e, d) => {
            if (e.type === 'dismissed' || !d) return setShow(null);
            onChange(d);
            if (Platform.OS === 'android' && mode === 'datetime' && show === 'date') setShow('time'); else setShow(Platform.OS === 'ios' ? show : null);
          }} />
      )}
      {show && Platform.OS === 'ios' && <Button small variant="soft" title={t('Close')} onPress={() => setShow(null)} />}
    </View>
  );
}

/** Pick an image (or PDF when allowed) and upload it; returns the storage key. */
export function useUploader(purpose: Purpose) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pickImage = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (r.canceled) return null;
    const a = r.assets[0];
    return run({ uri: a.uri, name: a.fileName ?? `photo-${Date.now()}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: (a as any).file });
  };
  /** Takes a photo with the camera (on the web: picks a file). */
  const takePhoto = async () => {
    if (Platform.OS === 'web') return pickImage();
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { setError('Allow camera access in your phone settings to take a photo.'); return null; }
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (r.canceled) return null;
    const a = r.assets[0];
    return run({ uri: a.uri, name: a.fileName ?? `photo-${Date.now()}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: (a as any).file });
  };
  /** Several photos at once (up to `max`); uploads them one by one. */
  const pickImages = async (max = 10) => {
    if (max <= 0) return [];
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsMultipleSelection: true, selectionLimit: max });
    if (r.canceled) return [];
    const out: Awaited<ReturnType<typeof upload>>[] = [];
    for (const a of r.assets.slice(0, max)) {
      const u = await run({ uri: a.uri, name: a.fileName ?? `photo-${Date.now()}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: (a as any).file });
      if (u) out.push(u);
    }
    return out;
  };
  const pickDocument = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true });
    if (r.canceled) return null;
    const a = r.assets[0];
    return run({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? 'application/pdf', file: (a as any).file });
  };
  const run = async (f: Parameters<typeof upload>[0]) => {
    setBusy(true); setError(null);
    try { return await upload(f, purpose); } catch (e) { setError((e as Error).message); return null; } finally { setBusy(false); }
  };
  return { pickImage, pickImages, takePhoto, pickDocument, busy, error };
}
