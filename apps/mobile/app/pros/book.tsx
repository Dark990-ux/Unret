import { CITIES } from '@unret/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { CitySelect } from '@/components/domain';
import { Method, PaymentMethodPicker } from '@/components/payment';
import { useTheme } from '@/components/theme';
import { Alert, Button, Card, Field, Input, Loader, Row, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { durationLabel, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Slots = { priceMinor: number; currency: string; durationMinutes: number; timezone: string; days: { date: string; slots: { startsAt: string; endsAt: string }[] }[] };

/** "⚡ Book now": pick a free time for a fixed-price service; the job is booked right away. */
export default function BookNow() {
  const th = useTheme();
  const { t, intl } = useT();
  const { me } = useAuth();
  const q = useLocalSearchParams<{ professionalId: string; categoryId: string; name?: string; service?: string; description?: string; city?: string; lat?: string; lng?: string; address?: string; payment?: string }>();
  const slots = useApi<Slots>(`/bookings/slots?professionalId=${q.professionalId}&categoryId=${q.categoryId}`);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [place, setPlace] = useState<{ city: string; lat?: number; lng?: number }>(() => {
    // Booking again: the address of the last job.
    if (q.city && q.lat && q.lng) return { city: q.city, lat: Number(q.lat), lng: Number(q.lng) };
    const c = CITIES.find((x) => x.name === ((me as any)?.city ?? q.city));
    return c ? { city: c.name, lat: c.lat, lng: c.lng } : { city: '' };
  });
  const [address, setAddress] = useState<string>(q.address || ((me as any)?.addressText ?? ''));
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<Method | null>(q.payment && q.payment !== 'DIRECT' ? (q.payment as Method) : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (slots.loading && !slots.data) return <Loader />;
  const s = slots.data;
  if (!s) return <Screen><Alert>{t(slots.error ?? 'This service cannot be booked instantly')}</Alert></Screen>;
  const days = s.days;
  const current = days.find((d) => d.date === (day ?? days[0]?.date));
  const dayLabel = (d: string) => new Intl.DateTimeFormat(intl, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const time = (iso: string) => new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit', timeZone: s.timezone }).format(new Date(iso));
  const ready = !!start && !!place.city && place.lat !== undefined && !!payment;

  const book = async () => {
    if (!ready) return;
    setBusy(true); setErr(null);
    try {
      const job = await api<{ id: string }>('/bookings', { body: { professionalId: q.professionalId, categoryId: q.categoryId, startsAt: start, city: place.city, lat: place.lat, lng: place.lng, addressText: address.trim() || undefined, note: note.trim() || undefined, paymentMethod: payment } });
      router.replace({ pathname: '/jobs/[id]', params: { id: job.id, booked: '1' } });
    } catch (e) {
      setErr((e as Error).message); setStart(null); setBusy(false); slots.reload();
    }
  };

  return (
    <Screen>
      <Card style={{ backgroundColor: th.sunSoft, borderColor: th.sunSoft }}>
        <Text variant="h2">⚡ {q.service}</Text>
        <Text variant="small">{q.name} · {money(s.priceMinor, s.currency, intl)} · {durationLabel(s.durationMinutes, t)}</Text>
        {q.description ? <Text variant="small">{q.description}</Text> : null}
      </Card>

      <Text variant="label">1. {t('Choose a time')}</Text>
      {!days.length ? <Alert tone="blue">{t('No free times in the next two weeks. You can still send a request.')}</Alert> : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((d) => {
              const on = d.date === current?.date;
              return (
                <Pressable key={d.date} onPress={() => { setDay(d.date); setStart(null); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: on ? th.brand : th.line, backgroundColor: on ? th.brand : th.card, alignItems: 'center' }}>
                  <Text style={{ fontWeight: '600', color: on ? '#fff' : th.text }}>{dayLabel(d.date)}</Text>
                  <Text style={{ fontSize: 11, color: on ? '#fff' : th.muted }}>{t('{n} free', { n: d.slots.length })}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {current?.slots.map((x) => {
              const on = start === x.startsAt;
              return (
                <Pressable key={x.startsAt} onPress={() => setStart(x.startsAt)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: on ? th.brand : th.line, backgroundColor: on ? th.brandSoft : th.card }}>
                  <Text style={{ fontWeight: on ? '700' : '400', color: on ? th.brand : th.text }}>{time(x.startsAt)}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      <Text variant="label">2. {t('Where')}</Text>
      <Field label={t('City')} required><CitySelect value={place.city} onChange={(city, lat, lng) => setPlace({ city, lat, lng })} /></Field>
      <Field label={t('Address')}><Input value={address} onChangeText={setAddress} placeholder={t('Street, number, apartment')} maxLength={300} /></Field>
      <Field label={t('Anything the professional should know? (optional)')}><Input value={note} onChangeText={setNote} multiline maxLength={1000} placeholder={t('e.g. 3rd floor, no lift; the socket is in the kitchen')} /></Field>

      <Text variant="label">3. {t('How will you pay?')}</Text>
      <PaymentMethodPicker value={payment} onChange={setPayment} />

      {err && <Alert>{t(err)}</Alert>}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="label">{start && current ? `${dayLabel(current.date)}, ${time(start)}` : t('Pick a time to book.')}</Text>
          <Text variant="label">{money(s.priceMinor, s.currency, intl)}</Text>
        </Row>
        <Text variant="small">{t('The price is fixed. Anything extra must be agreed in the app first. Free cancellation from the job page.')}</Text>
        <Button title={t('Confirm booking')} onPress={book} loading={busy} disabled={!ready} />
      </Card>
    </Screen>
  );
}
