'use client';

import { useEffect, useRef, useState } from 'react';
import { CitySelect } from './domain';
import { Alert, Button, Card, Field, Input, Select, cx } from './ui-exports';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export type SavedAddress = { id: string; kind: 'home' | 'work' | 'family' | 'other'; label: string | null; city: string; lat: number | null; lng: number | null; addressText: string | null; isDefault: boolean };
export type Place = { city: string; lat?: number; lng?: number; addressText: string };

const KIND: Record<SavedAddress['kind'], { icon: string; name: string }> = {
  home: { icon: '🏠', name: 'Home' }, work: { icon: '🏢', name: 'Work' }, family: { icon: '👪', name: 'Family' }, other: { icon: '📍', name: 'Other place' },
};
export const addressIcon = (a: Pick<SavedAddress, 'kind'>) => KIND[a.kind]?.icon ?? '📍';
export const addressName = (a: Pick<SavedAddress, 'kind' | 'label'>, t: (s: string) => string) => a.label || t(KIND[a.kind]?.name ?? 'Other place');
const same = (a: SavedAddress, p: Place) => a.city === p.city && (a.addressText ?? '') === (p.addressText ?? '');
const toPlace = (a: SavedAddress): Place => ({ city: a.city, lat: a.lat ?? undefined, lng: a.lng ?? undefined, addressText: a.addressText ?? '' });

/**
 * "Where?": saved addresses as one-tap choices (the default one is picked automatically), or another address typed
 * in, which can be saved to the address book on the spot.
 */
export function AddressPicker({ value, onChange, autoSelect = true }: { value: Place; onChange: (p: Place) => void; autoSelect?: boolean }) {
  const { t } = useT();
  const list = useApi<SavedAddress[]>('/users/me/addresses');
  const [other, setOther] = useState(false);
  const picked = useRef(false);
  const addresses = list.data ?? [];
  const selected = other ? null : addresses.find((a) => same(a, value)) ?? null;

  // Pick the default address once, unless the form already holds a different address (e.g. "book again").
  useEffect(() => {
    if (picked.current || !list.data) return;
    picked.current = true;
    const def = list.data.find((a) => a.isDefault);
    if (!list.data.length) return;
    if (list.data.some((a) => same(a, value))) return;
    if (autoSelect && def && (!value.addressText || !value.city)) onChange(toPlace(def));
    else setOther(true);
  }, [list.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const typing = other || !addresses.length || !selected;
  return (
    <div className="space-y-3" data-testid="address-picker">
      {addresses.length > 0 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Your addresses')}>
          {addresses.map((a) => {
            const on = !other && selected?.id === a.id;
            return (
              <button key={a.id} type="button" role="radio" aria-checked={on} onClick={() => { setOther(false); onChange(toPlace(a)); }}
                className={cx('max-w-full rounded-xl border px-3 py-2 text-left text-sm', on ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/40' : 'border-surface-line hover:bg-surface-sunk dark:border-white/15')}>
                <div className="font-medium text-ink dark:text-white">{addressIcon(a)} {addressName(a, t)}</div>
                <div className="truncate text-xs text-ink-muted">{[a.addressText, a.city].filter(Boolean).join(', ')}</div>
              </button>
            );
          })}
          <button type="button" role="radio" aria-checked={typing} onClick={() => { setOther(true); onChange({ city: value.city, lat: value.lat, lng: value.lng, addressText: '' }); }}
            className={cx('rounded-xl border border-dashed px-3 py-2 text-sm', typing ? 'border-brand-600 bg-brand-50 font-medium text-brand-800 dark:bg-brand-900/40 dark:text-white' : 'border-surface-line text-ink-soft dark:border-white/15 dark:text-white/70')}>
            ＋ {t('Another address')}
          </button>
        </div>
      )}
      {typing && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('City')} required><CitySelect value={value.city} onChange={(city, lat, lng) => onChange({ ...value, city, lat, lng })} /></Field>
            <Field label={t('Address')} hint={t('Only shared with the professional you hire.')}><Input value={value.addressText} onChange={(e) => onChange({ ...value, addressText: e.target.value })} placeholder={t('Street, number, apartment')} autoComplete="street-address" maxLength={300} /></Field>
          </div>
          {value.city && value.addressText.trim().length >= 3 && !addresses.some((a) => same(a, value)) && addresses.length < 10 && (
            <SaveAddressInline place={value} first={!addresses.length} onSaved={async () => { await list.reload(); setOther(false); }} />
          )}
        </>
      )}
    </div>
  );
}

function SaveAddressInline({ place, first, onSaved }: { place: Place; first: boolean; onSaved: () => void }) {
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
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-sunk p-3 text-sm dark:bg-white/5" data-testid="save-address">
      <span className="text-ink-soft dark:text-white/70">💾 {t('Save this address as')}</span>
      <Select value={kind} onChange={(e) => setKind(e.target.value as SavedAddress['kind'])} aria-label={t('Type')} className="w-36">
        {(Object.keys(KIND) as SavedAddress['kind'][]).map((k) => <option key={k} value={k}>{KIND[k].icon} {t(KIND[k].name)}</option>)}
      </Select>
      <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t('Name (optional)')} maxLength={40} className="w-44" />
      <Button type="button" size="sm" variant="outline" onClick={save} loading={busy}>{t('Save')}</Button>
      {err && <div className="w-full"><Alert>{t(err)}</Alert></div>}
    </div>
  );
}

/** Settings → "My addresses": rename, change, make default, delete, add. */
export function AddressBookCard() {
  const { t } = useT();
  const list = useApi<SavedAddress[]>('/users/me/addresses');
  const [edit, setEdit] = useState<(Partial<SavedAddress> & { lat?: number | null; lng?: number | null }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<SavedAddress[]>) => {
    setErr(null);
    try { list.setData(await fn()); setEdit(null); } catch (e) { setErr((e as Error).message); }
  };
  const saveEdit = () => edit && run(() => {
    const body = { kind: edit.kind, label: edit.label ?? '', city: edit.city, lat: edit.lat ?? undefined, lng: edit.lng ?? undefined, addressText: edit.addressText ?? '' };
    return edit.id ? api(`/users/me/addresses/${edit.id}`, { method: 'PATCH', body }) : api('/users/me/addresses', { body });
  });
  return (
    <Card id="addresses" className="space-y-4 p-5 sm:p-6" data-testid="address-book">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-ink dark:text-white">📍 {t('My addresses')}</h2>
        {!edit && (list.data?.length ?? 0) < 10 && <Button size="sm" variant="outline" onClick={() => setEdit({ kind: 'other', label: '', city: '', addressText: '' })}>＋ {t('Add address')}</Button>}
      </div>
      <p className="text-sm text-ink-muted">{t('Pick them in one tap when you post a request or book. Only the professional you hire sees the address.')}</p>
      {err && <Alert>{t(err)}</Alert>}
      {edit && (
        <div className="space-y-3 rounded-xl border border-surface-line p-4 dark:border-white/10">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Type')}><Select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as SavedAddress['kind'] })}>{(Object.keys(KIND) as SavedAddress['kind'][]).map((k) => <option key={k} value={k}>{KIND[k].icon} {t(KIND[k].name)}</option>)}</Select></Field>
            <Field label={t('Name (optional)')}><Input value={edit.label ?? ''} onChange={(e) => setEdit({ ...edit, label: e.target.value })} maxLength={40} placeholder={t("e.g. Parents' flat")} /></Field>
            <Field label={t('City')} required><CitySelect value={edit.city ?? ''} onChange={(city, lat, lng) => setEdit({ ...edit, city, lat, lng })} /></Field>
            <Field label={t('Address')}><Input value={edit.addressText ?? ''} onChange={(e) => setEdit({ ...edit, addressText: e.target.value })} maxLength={300} placeholder={t('Street, number, apartment')} /></Field>
          </div>
          <div className="flex gap-2"><Button size="sm" onClick={saveEdit} disabled={!edit.city}>{t('Save')}</Button><Button size="sm" variant="ghost" onClick={() => setEdit(null)}>{t('Cancel')}</Button></div>
        </div>
      )}
      {!list.data?.length && !edit ? <p className="text-sm text-ink-muted">{t('No saved addresses yet.')}</p> : (
        <ul className="divide-y divide-surface-line dark:divide-white/10">
          {list.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <div className="font-medium text-ink dark:text-white">{addressIcon(a)} {addressName(a, t)} {a.isDefault && <span className="ml-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">{t('Default')}</span>}</div>
                <div className="truncate text-sm text-ink-muted">{[a.addressText, a.city].filter(Boolean).join(', ')}</div>
              </div>
              <div className="flex gap-1">
                {!a.isDefault && <Button size="sm" variant="ghost" onClick={() => run(() => api(`/users/me/addresses/${a.id}`, { method: 'PATCH', body: { isDefault: true } }))}>{t('Make default')}</Button>}
                <Button size="sm" variant="ghost" onClick={() => setEdit({ ...a })}>{t('Edit')}</Button>
                <Button size="sm" variant="ghost" onClick={() => confirm(t('Delete this address?')) && run(() => api(`/users/me/addresses/${a.id}`, { method: 'DELETE' }))}>{t('Delete')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
