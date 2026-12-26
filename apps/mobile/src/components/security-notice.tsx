import { useColorScheme, View } from 'react-native';
import { Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** Shown on the sign-in screen: we never ask for passwords or personal details outside the app. */
export function SecurityNotice() {
  const { t } = useT();
  const darkMode = useColorScheme() === 'dark';
  const c = darkMode ? { bg: '#0f2e24', line: '#1f5a45', text: '#e6fff4' } : { bg: '#ecfdf5', line: '#a7f3d0', text: '#053b2c' };
  const title = t('UNRET will never ask for your password or personal details');
  const body = t('Not by phone, email, SMS or chat. Type your password only on this page. Your data travels over a secure connection and is kept protected.');
  return (
    <View accessible accessibilityLabel={`${title}. ${body}`} style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.bg, marginBottom: 16 }}>
      <Text style={{ fontSize: 18 }} importantForAccessibility="no">🛡️</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: c.text, marginTop: 2, lineHeight: 19 }}>{body}</Text>
      </View>
    </View>
  );
}
