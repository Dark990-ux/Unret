import { useEffect, useRef, useState } from 'react';
import { Alert as RNAlert, Pressable, View } from 'react-native';
import { CitySelect } from './domain';
import { useTheme } from './theme';
import { Alert, Button, Card, Chip, Field, Input, Row, Text } from './ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export type SavedAddress = { id: string; kind: 'home' | 'work' | 'family' | 'other'; label: string | null; city: string; lat: number | null; lng: number | null; addressText: string | null; isDefault: boolean };
export type Place = { city: string; lat?: number; lng?: number; addressText: string };

const KIND: Record<SavedAddress['kind'], { icon: string; name: string }> = {
  home: { icon: '🏠', name: 'Home' }, work: { icon: '🏢', name: 'Work' }, family: { icon: '👪', name: 'Family' }, other: { icon: '📍', name: 'Other place' },
};
const KINDS = Object.keys(KIND) as SavedAddress['kind'][];
export const addressIcon = (a: Pick<SavedAddress, 'kind'>) => KIND[a.kind]?.icon ?? '📍';
export const addressName = (a: Pick<SavedAddress, 'kind' | 'label'>, t: (s: string) => string) => a.label || t(KIND[a.kind]?.name ?? 'Other place');
const same = (a: SavedAddress, p: Place) => a.city === p.city && (a.addressText ?? '') === (p.addressText ?? '');
const toPlace = (a: SavedAddress): Place => ({ city: a.city, lat: a.lat ?? undefined, lng: a.lng ?? undefined, addressText: a.addressText ?? '' });

/** "Where?": saved addresses in one tap (the default is picked automatically), or another address that can be saved. */
export function AddressPicker({ value, onChange, autoSelect = true }: { value: Place; onChange: (p: Place) => void; autoSelect?: boolean }) {
  const th = useTheme();
  const { t } = useT();
  const list = useApi<SavedAddress[]>('/users/me/addresses');
  const [other, setOther] = useState(false);
  const picked = useRef(false);
  const addresses = list.data ?? [];
  const selected = other ? null : addresses.find((a) => same(a, value)) ?? null;
  useEffect(() => {
    if (picked.current || !list.data) return;
    picked.current = true;
    if (!list.data.length || list.data.some((a) => same(a, value))) return;
    const def = list.data.find((a) => a.isDefault);
    if (autoSelect && def && (!value.addressText || !value.city)) onChange(toPlace(def));
    else setOther(true);
  }, [list.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const typing = other || !addresses.length || !selected;

  return (
    <View style={{ gap: 10 }}>
      {addresses.map((a) => {
        const on = !other && selected?.id === a.id;
        return (
          <Pressable key={a.id} onPress={() => { setOther(false); onChange(toPlace(a)); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? th.brand : th.line, backgroundColor: on ? th.brandSoft : th.card }}>
            <Text style={{ fontSize: 20 }}>{addressIcon(a)}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="label">{addressName(a, t)}</Text>
              <Text variant="small" numberOfLines={1}>{[a.addressText, a.city].filter(Boolean).join(', ')}</Text>
            </View>
            {on && <Text style={{ color: th.brand, fontSize: 18 }}>✓</Text>}
          </Pressable>
        );
      })}
      {addresses.length > 0 && <Chip label={`＋ ${t('Another address')}`} selected={typing} onPress={() => { setOther(true); onChange({ ...value, addressText: '' }); }} />}
      {typing && (
        <>
          <Field label={t('City')} required><CitySelect value={value.city} onChange={(city, lat, lng) => onChange({ ...value, city, lat, lng })} /></Field>
          <Field label={t('Address')} hint={t('Only shared with the professional you hire.')}><Input value={value.addressText} onChangeText={(addressText) => onChange({ ...value, addressText })} placeholder={t('Street, number, apartment')} autoComplete="street-address" maxLength={300} /></Field>
          {value.city && value.addressText.trim().length >= 3 && !addresses.some((a) => same(a, value)) && addresses.length < 10 && (
            <SaveAddressInline place={value} first={!addresses.length} onSaved={async () => { await list.reload(); setOther(false); }} />
          )}
        </>
      )}
    </View>
  );
}

function SaveAddressInline({ place, first, onSaved }: { place: Place; first: boolean; onSaved: () => void }) {
  const th = useTheme();
  const { t } = useT();
  const [kind, setKind] = useState<SavedAddress['kind']>(first ? 'home' : 'other');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null);
    try { await api('/users/me/addresses', { body: { kind, label: label.trim() || undefined, city: place.city, lat: place.lat, lng: place.lng, addressText: place.addressText } }); onSaved(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 8, padding: 10, borderRadius: 12, backgroundColor: th.sunk }}>
      <Text variant="small">💾 {t('Save this address as')}</Text>
      <Row gap={6}>{KINDS.map((k) => <Chip key={k} label={`${KIND[k].icon} ${t(KIND[k].name)}`} selected={kind === k} onPress={() => setKind(k)} />)}</Row>
      <Input value={label} onChangeText={setLabel} placeholder={t('Name (optional)')} maxLength={40} />
      <Button small variant="outline" title={t('Save')} onPress={save} loading={busy} />
      {err && <Alert>{t(err)}</Alert>}
    </View>
  );
}

/** Settings → "My addresses". */
export function AddressBook() {
  const { t } = useT();
  const list = useApi<SavedAddress[]>('/users/me/addresses');
  const [edit, setEdit] = useState<{ id?: string; kind: SavedAddress['kind']; label: string; city: string; lat?: number; lng?: number; addressText: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<SavedAddress[]>) => { setErr(null); try { list.setData(await fn()); setEdit(null); } catch (e) { setErr((e as Error).message); } };
  const saveEdit = () => edit && run(() => {
    const body = { kind: edit.kind, label: edit.label, city: edit.city, lat: edit.lat, lng: edit.lng, addressText: edit.addressText };
    return edit.id ? api(`/users/me/addresses/${edit.id}`, { method: 'PATCH', body }) : api('/users/me/addresses', { body });
  });
  return (
    <Card>
      <Text variant="small">{t('Pick them in one tap when you post a request or book. Only the professional you hire sees the address.')}</Text>
      {err && <Alert>{t(err)}</Alert>}
      {list.data?.map((a) => (
        <View key={a.id} style={{ gap: 4 }}>
          <Text variant="label">{addressIcon(a)} {addressName(a, t)}{a.isDefault ? `  · ${t('Default')}` : ''}</Text>
          <Text variant="small">{[a.addressText, a.city].filter(Boolean).join(', ')}</Text>
          <Row gap={6}>
            {!a.isDefault && <Button small variant="ghost" title={t('Make default')} onPress={() => run(() => api(`/users/me/addresses/${a.id}`, { method: 'PATCH', body: { isDefault: true } }))} />}
            <Button small variant="ghost" title={t('Edit')} onPress={() => setEdit({ id: a.id, kind: a.kind, label: a.label ?? '', city: a.city, lat: a.lat ?? undefined, lng: a.lng ?? undefined, addressText: a.addressText ?? '' })} />
            <Button small variant="ghost" title={t('Delete')} onPress={() => RNAlert.alert(t('Delete this address?'), addressName(a, t), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: () => run(() => api(`/users/me/addresses/${a.id}`, { method: 'DELETE' })) }])} />
          </Row>
        </View>
      ))}
      {!list.data?.length && !edit && <Text variant="small">{t('No saved addresses yet.')}</Text>}
      {edit ? (
        <View style={{ gap: 8 }}>
          <Row gap={6}>{KINDS.map((k) => <Chip key={k} label={`${KIND[k].icon} ${t(KIND[k].name)}`} selected={edit.kind === k} onPress={() => setEdit({ ...edit, kind: k })} />)}</Row>
          <Input value={edit.label} onChangeText={(label) => setEdit({ ...edit, label })} placeholder={t('Name (optional)')} maxLength={40} />
          <CitySelect value={edit.city} onChange={(city, lat, lng) => setEdit({ ...edit, city, lat, lng })} />
          <Input value={edit.addressText} onChangeText={(addressText) => setEdit({ ...edit, addressText })} placeholder={t('Street, number, apartment')} maxLength={300} />
          <Row><Button small title={t('Save')} onPress={saveEdit} disabled={!edit.city} /><Button small variant="ghost" title={t('Cancel')} onPress={() => setEdit(null)} /></Row>
        </View>
      ) : (list.data?.length ?? 0) < 10 && <Button small variant="outline" title={`＋ ${t('Add address')}`} onPress={() => setEdit({ kind: 'other', label: '', city: '', addressText: '' })} />}
    </Card>
  );
}
