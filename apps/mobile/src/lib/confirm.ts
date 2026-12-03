import { Alert, Platform } from 'react-native';

/** Asks before doing something (native dialog, or the browser's confirm box on the web build, where Alert buttons do nothing). */
export function askConfirm(o: { title: string; message?: string; ok: string; cancel: string; destructive?: boolean; onYes: () => void }) {
  if (Platform.OS === 'web') {
    if ((globalThis as any).confirm?.([o.title, o.message].filter(Boolean).join('\n\n'))) o.onYes();
    return;
  }
  Alert.alert(o.title, o.message, [{ text: o.cancel, style: 'cancel' }, { text: o.ok, style: o.destructive ? 'destructive' : 'default', onPress: o.onYes }]);
}
