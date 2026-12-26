import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';

type AppConfig = { beta: boolean; betaCity: string | null };
let cached: Promise<AppConfig> | null = null;

/** Server settings shown to everyone (is this a beta, and where). Read once per app start. */
export function useAppConfig(): AppConfig | null {
  const [c, setC] = useState<AppConfig | null>(null);
  useEffect(() => {
    cached ??= api<AppConfig>('/app/config').catch(() => { cached = null; return { beta: false, betaCity: null }; });
    let alive = true;
    cached.then((v) => alive && setC(v));
    return () => { alive = false; };
  }, []);
  return c;
}

/** "Beta · City" on the home screen while the server runs as a beta. */
export function BetaPill() {
  const { t } = useT();
  const c = useAppConfig();
  if (!c?.beta) return null;
  return (
    <View accessible accessibilityLabel={`${t('Beta')}${c.betaCity ? `, ${c.betaCity}` : ''}. ${t('UNRET is being tested. Some things may still change.')}`}
      style={{ alignSelf: 'flex-start', backgroundColor: '#ffe7a3', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: '800', color: '#3a2a00' }}>{t('Beta')}{c.betaCity ? ` · ${c.betaCity}` : ''}</Text>
    </View>
  );
}
