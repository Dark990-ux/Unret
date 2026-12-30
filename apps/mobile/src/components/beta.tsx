import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';

export type AppConfig = {
  beta: boolean; betaCity: string | null;
  /** false: no "Pay through UNRET"; customers pay professionals directly. */
  onlinePayments: boolean;
  notice: { text: string; tone: 'info' | 'warning'; link: string | null } | null;
  company: Record<string, string> | null;
};
let cached: Promise<AppConfig> | null = null;

/** Server settings shown to everyone (is this a beta, and where). Read once per app start. */
export function useAppConfig(): AppConfig | null {
  const [c, setC] = useState<AppConfig | null>(null);
  useEffect(() => {
    cached ??= api<AppConfig>('/app/config').catch(() => { cached = null; return { beta: false, betaCity: null, onlinePayments: true, notice: null, company: null }; });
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

/** The owner's notice (Administration → Site settings), on the home screen. */
export function NoticeCard() {
  const c = useAppConfig();
  const [hidden, setHidden] = useState(false);
  const n = c?.notice;
  if (!n || hidden) return null;
  const warn = n.tone === 'warning';
  const open = () => { if (!n.link) return; if (n.link.startsWith('/')) router.push(n.link as never); else Linking.openURL(n.link); };
  return (
    <Pressable onPress={open} accessibilityRole={n.link ? 'link' : undefined} accessibilityLabel={n.text}
      style={{ marginTop: 10, flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: warn ? '#f2c46b' : '#c7c9f7', backgroundColor: warn ? '#fff6e0' : '#eef0ff' }}>
      <Text style={{ fontSize: 16 }}>{warn ? '⚠️' : '📣'}</Text>
      <Text style={{ flex: 1, color: warn ? '#3a2a00' : '#1b1d5c' }}>{n.text}{n.link ? ' ›' : ''}</Text>
      <Pressable onPress={() => setHidden(true)} accessibilityRole="button" accessibilityLabel="✕" hitSlop={12}><Text style={{ fontWeight: '800', color: warn ? '#3a2a00' : '#1b1d5c' }}>✕</Text></Pressable>
    </Pressable>
  );
}
