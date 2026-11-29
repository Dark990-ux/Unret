import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

// While the app is open, UNRET's own banner shows the notification (no duplicate system alert).
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: true }),
});

/** The token registered for the signed-in person on this phone (removed again at sign-out). */
let registeredToken: string | null = null;

/** Asks permission and registers the Expo push token with the API (POST /notifications/devices). */
export async function registerForPush() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'UNRET', importance: Notifications.AndroidImportance.HIGH });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return; // set after `eas init`
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await api('/notifications/devices', { body: { token, platform: Platform.OS } });
  registeredToken = token;
}

/**
 * Stops this phone receiving the person's notifications. Called before signing out,
 * so a shared or second-hand phone never shows someone else's messages.
 */
export async function unregisterPush() {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  await api(`/notifications/devices/${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => undefined);
}
