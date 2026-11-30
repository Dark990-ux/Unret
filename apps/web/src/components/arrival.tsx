'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, cx } from './ui-exports';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { useT } from '@/lib/i18n';

export const ETA_CHOICES = [10, 15, 20, 30, 45, 60];
type Arrival = { state: 'on_the_way' | 'arrived'; enRouteAt: string | null; etaAt: string | null; arrivedAt: string | null; position: { lat: number; lng: number; at: string } | null } | null;

/** Re-renders every 30 s so the countdown stays right. */
function useNow(ms = 30e3) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
export const mapLink = (p: { lat: number; lng: number }) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`;

/** Customer (and professional) view: "🚗 Ion is on the way · arrives in ~12 min (around 14:32)". */
export function ArrivalBanner({ arrival, name, active }: { arrival: Arrival; name: string; active: boolean }) {
  const { t, intl } = useT();
  const now = useNow();
  if (!arrival || !active) return null;
  if (arrival.state === 'arrived') return <Alert tone="green">📍 {t('{name} has arrived.', { name })}</Alert>;
  const eta = arrival.etaAt ? new Date(arrival.etaAt).getTime() : null;
  const min = eta ? Math.round((eta - now) / 60e3) : null;
  const clock = eta ? new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit' }).format(eta) : '';
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100" data-testid="arrival" role="status">
      <div className="font-semibold">🚗 {t('{name} is on the way', { name })}</div>
      <div className="text-sm">
        {min === null ? null : min > 1 ? t('Arrives in about {n} min (around {time}).', { n: min, time: clock }) : t('Should arrive any minute (expected around {time}).', { time: clock })}
      </div>
      {arrival.position && (
        <div className="mt-1 text-sm">
          <a href={mapLink(arrival.position)} target="_blank" rel="noopener noreferrer" className="font-medium underline">📍 {t('See where they are')}</a>
          <span className="text-sky-800/70 dark:text-sky-100/60"> · {t('updated {when}', { when: timeAgo(arrival.position.at, intl) })}</span>
        </div>
      )}
    </div>
  );
}

/** Professional: "On my way" with an arrival time, "Running late", "I've arrived". */
export function OnMyWayPanel({ jobId, arrival, canSetOff, onUpdated }: { jobId: string; arrival: Arrival; canSetOff: boolean; onUpdated: (j: any) => void }) {
  const { t } = useT();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const onTheWay = arrival?.state === 'on_the_way';
  if (!canSetOff && !onTheWay) return null;
  const run = async (path: string, body: object = {}) => {
    setBusy(true); setErr(null);
    try { onUpdated(await api(path, { method: 'POST', body })); setPicking(false); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const left = arrival?.etaAt ? Math.max(0, Math.round((new Date(arrival.etaAt).getTime() - now) / 60e3)) : 0;
  return (
    <div className="space-y-3 rounded-xl border border-surface-line p-4 dark:border-white/10" data-testid="on-my-way">
      {!onTheWay ? (
        !picking ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-ink-soft dark:text-white/70">{t('Leaving for this job? Let the customer know when you will arrive.')}</span>
            <Button onClick={() => setPicking(true)}>🚗 {t('On my way')}</Button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-sm font-medium text-ink dark:text-white">{t('I will arrive in about…')}</div>
            <div className="flex flex-wrap gap-2">
              {ETA_CHOICES.map((m) => <Button key={m} size="sm" variant="outline" disabled={busy} onClick={() => run(`/jobs/${jobId}/on-my-way`, { etaMinutes: m })}>{m} min</Button>)}
              <Button size="sm" variant="ghost" onClick={() => setPicking(false)}>{t('Cancel')}</Button>
            </div>
            <p className="text-xs text-ink-muted">{t('The customer gets a notification. To share your live location, use the UNRET app.')}</p>
          </div>
        )
      ) : (
        <div className="space-y-2">
          <div className="text-sm text-ink dark:text-white">🚗 {t('You are on the way. The customer expects you in about {n} min.', { n: left })}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-muted">{t('Running late?')}</span>
            {[10, 15, 30].map((m) => <Button key={m} size="sm" variant="outline" disabled={busy} onClick={() => run(`/jobs/${jobId}/on-my-way`, { etaMinutes: Math.min(240, Math.max(5, left + m)) })}>+{m} min</Button>)}
            <Button size="sm" className={cx('ml-auto')} loading={busy} onClick={() => run(`/jobs/${jobId}/arrived`)}>📍 {t("I've arrived")}</Button>
          </div>
        </div>
      )}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}
