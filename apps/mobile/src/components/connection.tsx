import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Connection, probe, retryNow, useConnection } from '@/lib/connection';
import { useT } from '@/lib/i18n';
import { useTheme } from './theme';
import { Button, Text } from './ui';

const tryAgain = async () => { if (await probe()) retryNow(); };

/** In place of a screen that can't load because of the connection. */
export function OfflineScreen({ connection }: { connection: Connection }) {
  const { t } = useT();
  const th = useTheme();
  const [busy, setBusy] = useState(false);
  const offline = connection === 'offline';
  return (
    <View testID="offline-screen" style={{ padding: 32, alignItems: 'center', gap: 10 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: th.sunk, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 28 }} accessibilityElementsHidden importantForAccessibility="no">{offline ? '📡' : '☁️'}</Text>
      </View>
      <Text variant="h2" style={{ textAlign: 'center' }}>{offline ? t('You’re offline') : t('UNRET can’t be reached')}</Text>
      <Text variant="small" style={{ textAlign: 'center', maxWidth: 320 }}>
        {offline ? t('Check your Wi-Fi or mobile data. This page loads by itself as soon as you’re back online.') : t('Our server isn’t answering right now. This is on our side; we keep trying and the page loads by itself when it’s back.')}
      </Text>
      <Button title={t('Try again')} icon="↻" loading={busy} onPress={async () => { setBusy(true); try { await tryAgain(); } finally { setBusy(false); } }} style={{ marginTop: 8 }} />
    </View>
  );
}

/**
 * A strip at the bottom while UNRET can't be reached, with "Try again". Retries by itself (5 s, 10 s, 20 s, then
 * every 30 s) and says "Back online" for a moment when it works again.
 */
export function ConnectionBanner() {
  const { t } = useT();
  const c = useConnection();
  const insets = useSafeAreaInsets();
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const prev = useRef(c);

  useEffect(() => {
    const was = prev.current;
    prev.current = c;
    if (was !== 'online' && c === 'online') {
      setBack(true);
      const tm = setTimeout(() => setBack(false), 3000);
      return () => clearTimeout(tm);
    }
  }, [c]);

  useEffect(() => {
    if (c === 'online') return;
    let delay = 5000;
    let tm: ReturnType<typeof setTimeout>;
    const tick = async () => { if (await probe()) return; delay = Math.min(delay * 2, 30000); tm = setTimeout(tick, delay); };
    tm = setTimeout(tick, delay);
    return () => clearTimeout(tm);
  }, [c]);

  if (c === 'online' && !back) return null;
  const offline = c === 'offline';
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 64, alignItems: 'center' }}>
      <View testID="connection-banner" accessibilityLiveRegion="polite" accessibilityRole="alert"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 520, width: '100%', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14,
          backgroundColor: c === 'online' ? '#047857' : '#14143a', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
        <Text style={{ flex: 1, color: '#fff', fontSize: 14 }}>
          {c === 'online' ? `✓ ${t('Back online')}` : offline ? t('You’re offline. Changes you make now won’t be saved.') : t('UNRET can’t be reached right now. We’re trying again.')}
        </Text>
        {c !== 'online' && (
          <Pressable onPress={async () => { setBusy(true); try { await tryAgain(); } finally { setBusy(false); } }} disabled={busy} accessibilityRole="button" accessibilityLabel={t('Try again')} hitSlop={8}
            style={{ borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 6, minWidth: 44, alignItems: 'center' }}>
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>{t('Try again')}</Text>}
          </Pressable>
        )}
      </View>
    </View>
  );
}
