import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { CategorySelect, CitySelect, useCategories, useUploader } from '@/components/domain';
import { CalendarSheet } from '@/components/date-picker';
import { WEEK, weekdayName, ymd } from '@/lib/availability';
import { Alert, Button, Card, Chip, Field, Input, Row, Screen, Segmented, Text } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { Method, PaymentMethodPicker } from '@/components/payment';
import { AddressPicker } from '@/components/addresses';
import { absUrl, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { majorToMinor } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { PhoneGate } from '@/components/phone-verify';
import { CITIES } from '@unret/shared';

export default function NewRequest() {
  const { t, intl, locale } = useT();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ category?: string; professionalId?: string; professionalName?: string; repeat?: string }>();
  const { flat } = useCategories();
  const [f, setF] = useState({ categoryId: params.category ?? '', title: '', description: '', serviceMode: 'ON_SITE', city: me?.city ?? '', lat: undefined as number | undefined, lng: undefined as number | undefined, addressText: me?.addressText ?? '', budgetMax: '', urgency: 'NORMAL', timeWindow: '' });
  // When the customer is available for the work
  const [when, setWhen] = useState<'any' | 'weekdays' | 'dates'>('any');
  const [days, setDays] = useState<number[]>([]);
  const [dates, setDates] = useState<Date[]>([]);
  const [calendar, setCalendar] = useState(false);
  const whenOk = when === 'any' || (when === 'weekdays' ? days.length > 0 : dates.length > 0);
  const [payment, setPayment] = useState<Method | null>(null);
  // Repeating a past job: same service, description and address, sent to the same professional.
  const repeat = useApi<any>(params.repeat ? `/rebook/jobs/${params.repeat}` : null);
  const [toEveryone, setToEveryone] = useState(false);
  const target = toEveryone ? null : repeat.data?.available ? { id: repeat.data.professionalId as string, name: repeat.data.professionalName as string } : params.professionalId ? { id: params.professionalId, name: params.professionalName || t('this professional') } : null;
  useEffect(() => {
    const d = repeat.data;
    if (!d) return;
    setF((s) => ({ ...s, categoryId: d.categoryId, title: d.title, description: d.description || s.description, serviceMode: d.serviceMode, city: d.city ?? s.city, lat: d.lat ?? undefined, lng: d.lng ?? undefined, addressText: d.addressText ?? s.addressText }));
    if (d.paymentMethod && d.paymentMethod !== 'DIRECT') setPayment(d.paymentMethod);
  }, [repeat.data]);
  const [files, setFiles] = useState<{ key: string; url: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const up = useUploader('request');
  // "Start with a photo": Claude suggests the service, title and description; the customer checks them.
  const ai = useApi<{ photoRequest: boolean }>('/ai/status');
  const [aiState, setAiState] = useState<{ busy: boolean; filled?: boolean; notUnderstood?: boolean; warning?: string | null; error?: string | null }>({ busy: false });
  const fromPhoto = async (source: 'camera' | 'library') => {
    const picked = source === 'camera' ? [await up.takePhoto()].filter(Boolean) as { key: string; url: string }[] : await up.pickImages(Math.min(4, 10 - files.length));
    if (!picked.length) return;
    setFiles((s) => [...s, ...picked]);
    setAiState({ busy: true });
    try {
      const r = await api<any>('/ai/photo-request', { body: { imageKeys: picked.slice(0, 4).map((x) => x.key), locale } });
      if (!r.understood || !r.suggestion) { setAiState({ busy: false, notUnderstood: true }); return; }
      const s = r.suggestion;
      setF((prev) => ({ ...prev, categoryId: s.categoryId ?? prev.categoryId, title: s.title || prev.title, description: s.description || prev.description, urgency: s.urgency ?? prev.urgency, serviceMode: s.serviceMode === 'REMOTE' ? 'REMOTE' : 'ON_SITE' }));
      setAiState({ busy: false, filled: true, warning: s.safetyWarning });
    } catch (e) { setAiState({ busy: false, error: (e as Error).message }); }
  };
  const cat = useMemo(() => flat.find((c) => c.id === f.categoryId), [flat, f.categoryId]);
  useEffect(() => { if (f.city && f.lat === undefined) { const c = CITIES.find((x) => x.name === f.city); if (c) setF((s) => ({ ...s, lat: c.lat, lng: c.lng })); } }, [f.city]);

  const submit = async (publish: boolean) => {
    setBusy(true); setErr(null);
    try {
      const remote = f.serviceMode === 'REMOTE';
      const r = await api('/requests', { body: {
        categoryId: f.categoryId, title: f.title.trim(), description: f.description.trim(), serviceMode: f.serviceMode,
        city: remote ? undefined : f.city, lat: remote ? undefined : f.lat, lng: remote ? undefined : f.lng, addressText: remote ? undefined : f.addressText || undefined,
        availabilityMode: when, availableWeekdays: when === 'weekdays' ? days : undefined, availableDates: when === 'dates' ? dates.map(ymd) : undefined, preferredTimeWindow: f.timeWindow || undefined, budgetMaxMinor: majorToMinor(f.budgetMax), urgency: f.urgency,
        attachmentKeys: files.map((x) => x.key), publish, paymentMethod: payment ?? undefined,
        // Opened from a professional's profile: the request goes to that professional only.
        professionalId: target?.id,
      } });
      router.replace(`/requests/${r.id}`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <PhoneGate />
      {repeat.data && (repeat.data.available
        ? <Alert tone="green">🔁 {t('Same job as last time with {name}. Check the details and choose when you are available.', { name: repeat.data.professionalName })}</Alert>
        : <Alert tone="amber">{t(repeat.data.reason)} {t('Your request will go to matching professionals instead.')}</Alert>)}
      {target ? (
        <>
          <Alert tone="blue">✦ {t('This request goes only to {name}. They will reply with an offer.', { name: target.name })}</Alert>
          <Text variant="small" style={{ textDecorationLine: 'underline' }} onPress={() => setToEveryone(true)}>{t('Send it to all matching professionals instead')}</Text>
        </>
      ) : <Text variant="small">{t('Free and without obligation. Matching professionals will send you offers.')}</Text>}
      {ai.data?.photoRequest && !aiState.filled && (
        <Card>
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <Text style={{ fontSize: 30 }}>📸</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="label">{t('Start with a photo')}</Text>
              <Text variant="small">{t('Take a photo of the problem and we fill in the request for you. You can change everything before posting.')}</Text>
            </View>
          </Row>
          {aiState.busy ? <Row gap={8}><ActivityIndicator /><Text variant="small">{t('Looking at your photo…')}</Text></Row> : (
            <Row style={{ flexWrap: 'nowrap' }}>
              <Button small title={`📷 ${t('Take a photo')}`} onPress={() => fromPhoto('camera')} style={{ flex: 1 }} loading={up.busy} />
              <Button small variant="outline" title={`🖼 ${t('From gallery')}`} onPress={() => fromPhoto('library')} style={{ flex: 1 }} />
            </Row>
          )}
          {aiState.notUnderstood && <Alert tone="amber">{t('We could not tell what the job is from this photo. The photo is attached — please choose the service and describe it below.')}</Alert>}
          {aiState.error && <Alert>{aiState.error}</Alert>}
        </Card>
      )}
      {aiState.filled && <Alert tone="green">✨ {t('Filled in from your photo. Check the service, title and description, and change anything that is not right.')}</Alert>}
      {aiState.warning && <Alert tone="amber">⚠️ {aiState.warning}</Alert>}
      <Card>
        <Text variant="h2">1. {t('What do you need?')}</Text>
        <Field label={t('Service')} required><CategorySelect value={f.categoryId} onChange={(categoryId) => setF({ ...f, categoryId, serviceMode: 'ON_SITE' })} /></Field>
        {cat?.requiredVerifications.includes('QUALIFICATION') && <Alert tone="blue">{t('This service is regulated. Your request will only be sent to professionals with a verified qualification.')}</Alert>}
        <Field label={t('Title')} hint={t('e.g. “Install 5 new sockets in the living room”')} required><Input value={f.title} onChangeText={(title) => setF({ ...f, title })} maxLength={140} accessibilityLabel={t('Title')} /></Field>
        <Field label={t('Description')} hint={t('Describe the job: what, how much, any details that help professionals quote accurately.')} required><Input multiline value={f.description} onChangeText={(description) => setF({ ...f, description })} accessibilityLabel={t('Description')} /></Field>
        <Text variant="label">{t('Photos or documents')}</Text>
        <Row>
          {files.map((x) => (
            <View key={x.key} testID="photo-thumb">
              <Image source={{ uri: absUrl(x.url)! }} style={{ width: 72, height: 72, borderRadius: 12 }} accessibilityLabel={t('Photo')} />
              <Pressable onPress={() => setFiles((s) => s.filter((y) => y.key !== x.key))} accessibilityRole="button" accessibilityLabel={t('Remove photo')} hitSlop={8}
                style={{ position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: '#14143a', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' }}>
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✕</Text>
              </Pressable>
            </View>
          ))}
          {files.length < 10 && <Button small variant="outline" title={files.length ? `＋ ${t('Add more photos')}` : `📷 ${t('Add photos')}`} loading={up.busy}
            onPress={async () => { const r = await up.pickImages(10 - files.length); if (r.length) setFiles((s) => [...s, ...r]); }} />}
        </Row>
        <Text variant="small">{t('Up to 10 photos. Photos help professionals give an accurate price.')}</Text>
        {up.error && <Alert>{up.error}</Alert>}
      </Card>
      <Card>
        <Text variant="h2">2. {t('Where?')}</Text>
        {cat?.remoteAllowed && <Segmented value={f.serviceMode} onChange={(serviceMode) => setF({ ...f, serviceMode })} items={[{ value: 'ON_SITE', label: t('At my location') }, { value: 'REMOTE', label: t('Remote / online') }, { value: 'EITHER', label: t('Either is fine') }]} />}
        {f.serviceMode !== 'REMOTE' && (
          <>
            <AddressPicker value={{ city: f.city, lat: f.lat, lng: f.lng, addressText: f.addressText }} onChange={(p) => setF((s) => ({ ...s, city: p.city, lat: p.lat, lng: p.lng, addressText: p.addressText }))} autoSelect={!params.repeat} />
          </>
        )}
      </Card>
      <Card>
        <Text variant="h2">3. {t('When and budget')}</Text>
        <Field label={t('When are you available?')} hint={t('The days the professional can come and do the work.')}>
          <Row gap={6}>{([['any', `🗓️ ${t('Every day')}`], ['weekdays', t('Specific days')], ['dates', `📅 ${t('Specific dates')}`]] as const).map(([v, l]) => <Chip key={v} label={l} selected={when === v} onPress={() => setWhen(v)} />)}</Row>
        </Field>
        {when === 'weekdays' && (
          <View style={{ gap: 6 }} testID="weekday-picker">
            <Row gap={6}>{WEEK.map((d) => <Chip key={d} label={weekdayName(d, intl)} selected={days.includes(d)} onPress={() => setDays((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]))} />)}</Row>
            <Row gap={6}>
              <Chip label={t('Mon–Fri')} selected={days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))} onPress={() => setDays([1, 2, 3, 4, 5])} />
              <Chip label={t('Weekend')} selected={days.length === 2 && days.includes(0) && days.includes(6)} onPress={() => setDays([6, 0])} />
            </Row>
            {!days.length && <Text variant="small">{t('Tap the days that suit you.')}</Text>}
          </View>
        )}
        {when === 'dates' && (
          <View style={{ gap: 8 }} testID="dates-picker">
            <Button variant="outline" title={dates.length ? `📅 ${t('{n} days selected', { n: dates.length })} · ${t('Change')}` : `📅 ${t('Choose dates in the calendar')}`} onPress={() => setCalendar(true)} />
            {dates.length > 0 && <Row gap={6}>{dates.map((d) => <Chip key={ymd(d)} label={`${d.toLocaleDateString(intl, { weekday: 'short', day: 'numeric', month: 'short' })}  ✕`} selected onPress={() => setDates((l) => l.filter((x) => ymd(x) !== ymd(d)))} />)}</Row>}
            <CalendarSheet visible={calendar} value={null} mode="multi" values={dates} onPickMany={setDates} onClose={() => setCalendar(false)} />
          </View>
        )}
        <Field label={t('Time of day')}>
          <Row gap={6}>{[['', t('Any time')], ['morning', t('Morning')], ['afternoon', t('Afternoon')], ['evening', t('Evening')]].map(([v, l]) => <Chip key={v} label={l} selected={f.timeWindow === v} onPress={() => setF({ ...f, timeWindow: v })} />)}</Row>
        </Field>
        <Field label={t('Urgency')}>
          <Segmented value={f.urgency} onChange={(urgency) => setF({ ...f, urgency })} items={[{ value: 'LOW', label: t('Not urgent') }, { value: 'NORMAL', label: t('Normal') }, { value: 'HIGH', label: t('Soon') }, { value: 'EMERGENCY', label: t('Emergency') }]} />
        </Field>
        <Field label={t('Budget up to (RON)')} hint={t('Optional')}><Input value={f.budgetMax} onChangeText={(budgetMax) => setF({ ...f, budgetMax })} keyboardType="decimal-pad" /></Field>
      </Card>
      <Card>
        <Text variant="h2">4. {t('How will you pay?')}</Text>
        <PaymentMethodPicker value={payment} onChange={setPayment} />
      </Card>
      {err && <Alert>{err}</Alert>}
      <Button title={t('Publish request')} onPress={() => submit(true)} loading={busy} disabled={!f.categoryId || f.title.length < 5 || f.description.length < 20 || !payment || !whenOk} />
      {!payment && <Text variant="small" style={{ textAlign: 'center' }}>{t('Choose how you will pay to publish the request.')}</Text>}
      {!whenOk && <Text variant="small" style={{ textAlign: 'center' }}>{t('Choose the days when you are available.')}</Text>}
      <Row style={{ flexWrap: 'nowrap' }}>
        <Button title={`‹ ${t('Back')}`} variant="outline" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} style={{ flex: 1 }} />
        <Button title={t('Save as draft')} variant="ghost" onPress={() => submit(false)} disabled={busy || !f.categoryId || f.title.length < 5} style={{ flex: 1 }} />
      </Row>
      <View style={{ height: 20 }} />
    </Screen>
  );
}
