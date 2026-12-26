import { router, Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { installErrorReporting, reportError, setCurrentScreen } from '@/lib/errors';
import { Platform, Pressable, Text } from 'react-native';
import { saveSession } from '@/lib/api';
import { secureStorage } from '@/lib/storage';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '@/components/theme';
import { AuthProvider } from '@/lib/auth';
import { I18nProvider, useT } from '@/lib/i18n';
import { NotificationBanner, usePushNavigation } from '@/components/notify';
import { ConnectionBanner } from '@/components/connection';

function BackButton() {
  const t = useTheme();
  const { t: tr } = useT();
  return (
    <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} accessibilityRole="button" accessibilityLabel={tr('Back')} hitSlop={10}
      style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 12, paddingVertical: 4 }}>
      <Text style={{ color: t.brand, fontSize: 26, lineHeight: 26, marginRight: 2 }}>‹</Text>
      <Text style={{ color: t.brand, fontSize: 16, fontWeight: '600' }}>{tr('Back')}</Text>
    </Pressable>
  );
}

installErrorReporting();

function Nav() {
  const t = useTheme();
  const { t: tr } = useT();
  usePushNavigation();
  // Errors are reported with the screen the person was on (ids removed by the server).
  const pathname = usePathname();
  useEffect(() => { setCurrentScreen(pathname); }, [pathname]);
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: t.card }, headerTintColor: t.text, headerTitleStyle: { fontWeight: '600' }, contentStyle: { backgroundColor: t.bg }, headerBackVisible: false, headerLeft: () => <BackButton /> }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="search" options={{ title: tr('Find professionals') }} />
        <Stack.Screen name="pros/[id]" options={{ title: '' }} />
        <Stack.Screen name="pro/invite" options={{ title: tr('Invite a colleague') }} />
        <Stack.Screen name="pro/earnings" options={{ title: tr('Earnings report') }} />
        <Stack.Screen name="pro/templates" options={{ title: tr('Offer templates') }} />
        <Stack.Screen name="verify-phone" options={{ title: tr('Confirm your phone number') }} />
        <Stack.Screen name="my-pros" options={{ title: tr('Your professionals') }} />
        <Stack.Screen name="pros/book" options={{ title: tr('Book now'), presentation: 'modal' }} />
        <Stack.Screen name="requests/new" options={{ title: tr('Post a request'), presentation: 'modal' }} />
        <Stack.Screen name="requests/[id]" options={{ title: tr('Request details') }} />
        <Stack.Screen name="pro/requests/[id]" options={{ title: tr('Request details') }} />
        <Stack.Screen name="pro/onboard" options={{ title: tr('Offer your services') }} />
        <Stack.Screen name="help/index" options={{ title: tr('Help & support') }} />
        <Stack.Screen name="feedback" options={{ title: tr('Feedback'), presentation: 'modal' }} />
        <Stack.Screen name="help/new" options={{ title: tr('Write to UNRET') }} />
        <Stack.Screen name="help/[id]" options={{ title: tr('Support') }} />
        <Stack.Screen name="pro/profile" options={{ title: tr('Edit profile') }} />
        <Stack.Screen name="pro/payout" options={{ title: tr('Payout account (IBAN)') }} />
        <Stack.Screen name="pro/availability" options={{ title: tr('Calendar & availability') }} />
        <Stack.Screen name="jobs/[id]" options={{ title: tr('Job') }} />
        <Stack.Screen name="messages/[id]" options={{ title: tr('Messages') }} />
        <Stack.Screen name="notifications" options={{ title: tr('Notifications') }} />
        <Stack.Screen name="settings" options={{ title: tr('Settings') }} />
      </Stack>
      <NotificationBanner />
      <ConnectionBanner />
    </>
  );
}

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  (window as any).__unretPreview = {
    async switchUser(session: { accessToken: string; refreshToken: string }, mode: 'customer' | 'professional') {
      await secureStorage.set('unret.mode', mode);
      await saveSession(session);
      if (router.canDismiss()) router.dismissAll();
      router.replace('/(tabs)');
    },
  };
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <AuthProvider>
            <Nav />
          </AuthProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Safety net for the whole app: if a screen crashes, show a friendly message with
 * "Try again" / "Go home" instead of a black screen. Runs outside the providers,
 * so it uses plain styles and both languages.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  if (__DEV__) console.error(error);
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => { reportError(error, { screenCrash: true }); }, [error]);
  const btn = { backgroundColor: '#2f33d6', paddingVertical: 12, paddingHorizontal: 22, borderRadius: 12, marginTop: 12, minWidth: 200, alignItems: 'center' as const };
  return (
    <SafeAreaProvider>
      <Pressable accessible={false} style={{ flex: 1, backgroundColor: '#f6f5fb', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ fontSize: 40 }}>🛠️</Text>
        <Text style={{ fontSize: 20, fontWeight: '700', color: '#16163a', marginTop: 10, textAlign: 'center' }}>Something went wrong</Text>
        <Text style={{ fontSize: 15, color: '#5d5d7a', marginTop: 4, textAlign: 'center' }}>Ceva nu a mers bine</Text>
        <Pressable style={btn} onPress={() => retry()} accessibilityRole="button"><Text style={{ color: '#fff', fontWeight: '700' }}>Try again · Încearcă din nou</Text></Pressable>
        <Pressable style={{ ...btn, backgroundColor: 'transparent', borderWidth: 1, borderColor: '#2f33d6' }} onPress={() => { try { router.replace('/'); } catch { /* ignore */ } retry(); }} accessibilityRole="button"><Text style={{ color: '#2f33d6', fontWeight: '700' }}>Home · Acasă</Text></Pressable>
      </Pressable>
    </SafeAreaProvider>
  );
}
