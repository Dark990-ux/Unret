import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import { useTheme } from './theme';
import { Alert, Button, Card, Row, Text } from './ui';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { useT } from '@/lib/i18n';

export const ETA_CHOICES = [10, 15, 20, 30, 45, 60];
type Arrival = { state: 'on_the_way' | 'arrived'; enRouteAt: string | null; etaAt: string | null; arrivedAt: string | null; position: { lat: number; lng: number; at: string } | null } | null;

function useNow(ms = 30e3) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
const mapLink = (p: { lat: number; lng: number }) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`;

/** Customer: "🚗 Ion is on the way · arrives in about 12 min (around 14:32)". */
export function ArrivalBanner({ arrival, name, active }: { arrival: Arrival; name: string; active: boolean }) {
  const th = useTheme();
  const { t, intl } = useT();
  const now = useNow();
  if (!arrival || !active) return null;
  if (arrival.state === 'arrived') return <Alert tone="green">📍 {t('{name} has arrived.', { name })}</Alert>;
  const eta = arrival.etaAt ? new Date(arrival.etaAt).getTime() : null;
  const min = eta ? Math.round((eta - now) / 60e3) : null;
  const clock = eta ? new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit' }).format(eta) : '';
  return (
    <Card style={{ backgroundColor: th.brandSoft, borderColor: th.brandSoft }}>
      <Text variant="label">🚗 {t('{name} is on the way', { name })}</Text>
      {min !== null && <Text>{min > 1 ? t('Arrives in about {n} min (around {time}).', { n: min, time: clock }) : t('Should arrive any minute (expected around {time}).', { time: clock })}</Text>}
      {arrival.position && (
        <Text variant="small">
          <Text variant="small" style={{ color: th.brand, fontWeight: '600' }} onPress={() => Linking.openURL(mapLink(arrival.position!))}>📍 {t('See where they are')}</Text>
          {' · '}{t('updated {when}', { when: timeAgo(arrival.position.at, intl) })}
        </Text>
      )}
    </Card>
  );
}

/**
 * Professional: "On my way" with an arrival time; while on the way the app shares the position (if allowed) every
 * ~30 s while this screen is open, plus "Running late" and "I've arrived".
 */
export function OnMyWayPanel({ jobId, arrival, canSetOff, onUpdated }: { jobId: string; arrival: Arrival; canSetOff: boolean; onUpdated: (j: any) => void }) {
  const th = useTheme();
  const { t } = useT();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [share, setShare] = useState(true);
  const [sharing, setSharing] = useState(!!arrival?.position);
  const onTheWay = arrival?.state === 'on_the_way';
  const watch = useRef<Location.LocationSubscription | null>(null);

  // Live position while on the way and sharing; stops when leaving the screen or arriving.
  useEffect(() => {
    if (!onTheWay || !sharing) return;
    let gone = false;
    (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted || gone) return;
      watch.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 30e3, distanceInterval: 100 }, (p) => {
        api(`/jobs/${jobId}/location`, { body: { lat: p.coords.latitude, lng: p.coords.longitude } }).catch(() => undefined);
      });
      if (gone) watch.current.remove();
    })();
    return () => { gone = true; watch.current?.remove(); watch.current = null; };
  }, [onTheWay, sharing, jobId]);

  if (!canSetOff && !onTheWay) return null;
  const run = async (path: string, body: object = {}) => {
    setBusy(true); setErr(null);
    try { onUpdated(await api(path, { method: 'POST', body })); setPicking(false); return true; } catch (e) { setErr(t((e as Error).message)); return false; } finally { setBusy(false); }
  };
  const setOff = async (etaMinutes: number) => {
    let pos: { lat: number; lng: number } | null = null;
    if (share) {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) {
          const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        }
      } catch { /* the time is still sent without the position */ }
    }
    if (await run(`/jobs/${jobId}/on-my-way`, { etaMinutes, ...(pos ?? {}) })) setSharing(!!pos);
  };
  const left = arrival?.etaAt ? Math.max(0, Math.round((new Date(arrival.etaAt).getTime() - now) / 60e3)) : 0;

  return (
    <Card>
      {!onTheWay ? (
        !picking ? (
          <>
            <Text variant="small">{t('Leaving for this job? Let the customer know when you will arrive.')}</Text>
            <Button title={`🚗 ${t('On my way')}`} onPress={() => setPicking(true)} />
          </>
        ) : (
          <>
            <Text variant="label">{t('I will arrive in about…')}</Text>
            <Row gap={6}>{ETA_CHOICES.map((m) => <Button key={m} small variant="outline" title={`${m} min`} disabled={busy} onPress={() => setOff(m)} />)}</Row>
            <Row style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
              <Switch value={share} onValueChange={setShare} trackColor={{ true: th.brand }} accessibilityLabel={t('Share my live location until I arrive')} />
              <Text variant="small" style={{ flex: 1 }}>{t('Share my live location until I arrive (only while this screen is open). It is deleted when you arrive.')}</Text>
            </Row>
            <Button small variant="ghost" title={t('Cancel')} onPress={() => setPicking(false)} />
          </>
        )
      ) : (
        <>
          <Text>🚗 {t('You are on the way. The customer expects you in about {n} min.', { n: left })}</Text>
          {sharing ? (
            <Row style={{ alignItems: 'center' }}>
              <Text variant="small" style={{ flex: 1 }}>📍 {t('Sharing your location with the customer.')}</Text>
              <Button small variant="ghost" title={t('Stop sharing')} onPress={async () => { setSharing(false); await run(`/jobs/${jobId}/stop-sharing`); }} />
            </Row>
          ) : null}
          <Text variant="small">{t('Running late?')}</Text>
          <Row gap={6}>{[10, 15, 30].map((m) => <Button key={m} small variant="outline" title={`+${m} min`} disabled={busy} onPress={() => run(`/jobs/${jobId}/on-my-way`, { etaMinutes: Math.min(240, Math.max(5, left + m)) })} />)}</Row>
          <Button title={`📍 ${t("I've arrived")}`} loading={busy} onPress={async () => { setSharing(false); await run(`/jobs/${jobId}/arrived`); }} />
        </>
      )}
      {err && <Alert>{err}</Alert>}
    </Card>
  );
}
