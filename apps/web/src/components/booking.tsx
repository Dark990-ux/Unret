'use client';

import { citiesFor } from '@unret/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CitySelect } from './domain';
import { Method, PaymentMethodPicker } from './payment';
import { Alert, Button, Field, Input, Modal, Spinner, Textarea, cx } from './ui-exports';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { durationLabel, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export type InstantService = { categoryId: string; categoryName: string; description: string | null; indicativePriceMinor: number | null; currency: string; durationMinutes?: number | null };
type Slots = { priceMinor: number; currency: string; durationMinutes: number; timezone: string; days: { date: string; slots: { startsAt: string; endsAt: string }[] }[] };

/** "⚡ Book now – 150 lei" button for a service the professional sells at a fixed price. */
export function BookNowButton({ pro, service, className, size }: { pro: { id: string; displayName: string; city: string | null }; service: InstantService; className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const { t, intl } = useT();
  const { me: user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} className={className} data-testid="book-now" onClick={() => (user ? setOpen(true) : router.push(`/login?next=/pros/${pro.id}`))}>
        ⚡ {t('Book now')} – {money(service.indicativePriceMinor, service.currency, intl)}
      </Button>
      {open && <BookingModal pro={pro} service={service} onClose={() => setOpen(false)} />}
    </>
  );
}

export type BookingPrefill = { city?: string | null; lat?: number | null; lng?: number | null; addressText?: string | null; paymentMethod?: string | null };

export function BookingModal({ pro, service, onClose, prefill }: { pro: { id: string; displayName: string; city: string | null }; service: InstantService; onClose: () => void; prefill?: BookingPrefill }) {
  const { t, intl } = useT();
  const { me: user } = useAuth();
  const router = useRouter();
  const slots = useApi<Slots>(`/bookings/slots?professionalId=${pro.id}&categoryId=${service.categoryId}`);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [place, setPlace] = useState<{ city: string; lat?: number; lng?: number }>(() => {
    // Start from the customer's city (or the professional's), with its coordinates.
    if (prefill?.city && prefill.lat != null && prefill.lng != null) return { city: prefill.city, lat: prefill.lat, lng: prefill.lng };
    const c = citiesFor(user?.countryCode ?? 'RO').find((x) => x.name === (user?.city ?? pro.city));
    return c ? { city: c.name, lat: c.lat, lng: c.lng } : { city: '' };
  });
  const [address, setAddress] = useState(prefill?.addressText ?? user?.addressText ?? '');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<Method | null>(prefill?.paymentMethod && prefill.paymentMethod !== 'DIRECT' ? (prefill.paymentMethod as Method) : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const s = slots.data;
  const tz = s?.timezone ?? 'Europe/Bucharest';
  const days = s?.days ?? [];
  const current = days.find((d) => d.date === (day ?? days[0]?.date));
  const dayLabel = (d: string) => new Intl.DateTimeFormat(intl, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const time = (iso: string) => new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(iso));
  const ready = !!start && !!place.city && place.lat !== undefined && !!payment;


  const book = async () => {
    if (!ready) return;
    setBusy(true); setErr(null);
    try {
      const job = await api<{ id: string }>('/bookings', { body: { professionalId: pro.id, categoryId: service.categoryId, startsAt: start, city: place.city, lat: place.lat, lng: place.lng, addressText: address.trim() || undefined, note: note.trim() || undefined, paymentMethod: payment } });
      router.push(`/jobs/${job.id}?booked=1`);
    } catch (e) {
      setErr((e as Error).message);
      slots.reload();
      setStart(null);
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t('Book now')} wide>
      <div className="space-y-5" data-testid="booking-modal">
        <div>
          <h2 className="text-lg font-semibold text-ink dark:text-white">⚡ {service.categoryName}</h2>
          <p className="text-sm text-ink-muted">{pro.displayName} · {money(service.indicativePriceMinor, service.currency, intl)} · {durationLabel(service.durationMinutes ?? 60, t)}</p>
          {service.description && <p className="mt-1 text-sm text-ink-soft dark:text-white/70">{service.description}</p>}
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium text-ink dark:text-white">1. {t('Choose a time')}</div>
          {slots.loading ? <Spinner /> : !days.length ? (
            <Alert tone="blue">{t('No free times in the next two weeks. You can still send a request.')}</Alert>
          ) : (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {days.map((d) => (
                  <button key={d.date} type="button" onClick={() => { setDay(d.date); setStart(null); }}
                    className={cx('shrink-0 rounded-xl border px-3 py-2 text-center text-sm', d.date === current?.date ? 'border-brand-700 bg-brand-700 text-white' : 'border-surface-line text-ink dark:border-white/15 dark:text-white')}>
                    <div className="font-medium">{dayLabel(d.date)}</div><div className="text-xs opacity-75">{t('{n} free', { n: d.slots.length })}</div>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {current?.slots.map((x) => (
                  <button key={x.startsAt} type="button" onClick={() => setStart(x.startsAt)} data-testid="slot"
                    className={cx('rounded-lg border px-3 py-1.5 text-sm tabular-nums', start === x.startsAt ? 'border-brand-700 bg-brand-50 font-semibold text-brand-800 dark:bg-brand-500/20 dark:text-white' : 'border-surface-line dark:border-white/15')}>
                    {time(x.startsAt)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="space-y-3">
          <div className="text-sm font-medium text-ink dark:text-white">2. {t('Where')}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('City')}><CitySelect value={place.city} onChange={(city, lat, lng) => setPlace({ city, lat, lng })} /></Field>
            <Field label={t('Address')}><Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t('Street, number, apartment')} maxLength={300} /></Field>
          </div>
          <Field label={t('Anything the professional should know? (optional)')}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={t('e.g. 3rd floor, no lift; the socket is in the kitchen')} /></Field>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium text-ink dark:text-white">3. {t('How will you pay?')}</div>
          <PaymentMethodPicker value={payment} onChange={setPayment} name="booking-payment" />
        </div>

        {err && <Alert>{t(err)}</Alert>}
        <div className="flex flex-col gap-3 rounded-xl bg-surface-sunk p-4 dark:bg-white/5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            {start ? <><b>{dayLabel(current?.date ?? '')}, {time(start)}</b> · {money(service.indicativePriceMinor, service.currency, intl)}</> : <span className="text-ink-muted">{t('Pick a time to book.')}</span>}
            <div className="text-xs text-ink-muted">{t('The price is fixed. Anything extra must be agreed in the app first. Free cancellation from the job page.')}</div>
          </div>
          <Button onClick={book} loading={busy} disabled={!ready} data-testid="confirm-booking">{t('Confirm booking')}</Button>
        </div>
      </div>
    </Modal>
  );
}

type RebookInfo = {
  jobId: string; professionalId: string; professionalName: string; available: boolean; reason: string | null; categoryId: string; title: string; description: string;
  city: string | null; lat: number | null; lng: number | null; addressText: string | null; paymentMethod: string | null; lastPriceMinor: number; currency: string;
  bookNow: { categoryId: string; priceMinor: number; currency: string; durationMinutes: number } | null;
};

/**
 * "🔁 Book again" for a past job: opens "Book now" with the same address when the professional sells the service at a
 * fixed price, otherwise a request with the old details, sent only to the same professional.
 */
export function BookAgainButton({ jobId, label, variant, size, className }: { jobId: string; label?: string; variant?: 'primary' | 'outline'; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const { t } = useT();
  const router = useRouter();
  const [info, setInfo] = useState<RebookInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await api<RebookInfo>(`/rebook/jobs/${jobId}`);
      if (r.bookNow) setInfo(r);
      else router.push(`/requests/new?repeat=${jobId}`);
    } catch {
      router.push(`/requests/new?repeat=${jobId}`);
    } finally { setBusy(false); }
  };
  return (
    <>
      <Button variant={variant} size={size} className={className} loading={busy} onClick={go} data-testid="book-again">🔁 {label ?? t('Book again')}</Button>
      {info?.bookNow && (
        <BookingModal onClose={() => setInfo(null)} pro={{ id: info.professionalId, displayName: info.professionalName, city: info.city }}
          service={{ categoryId: info.bookNow.categoryId, categoryName: info.title, description: null, indicativePriceMinor: info.bookNow.priceMinor, currency: info.bookNow.currency, durationMinutes: info.bookNow.durationMinutes }}
          prefill={info} />
      )}
    </>
  );
}
