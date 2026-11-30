import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { api } from './api';

/** Expo Go doesn't expose the notifications native module on Android (SDK 53+). */
export const isExpoGo =
  Constants.executionEnvironment === 'storeClient' ||
  Constants.appOwnership === 'expo' ||
  (Constants as any).expoGoConfig != null;

let registered = false;

/**
 * Register the device's Expo push token with the panel backend.
 * Skipped in Expo Go (no remote push) and until an EAS projectId exists.
 */
export async function registerPushToken() {
  if (registered || Platform.OS === 'web' || isExpoGo) return;

  const projectId =
    (Constants.expoConfig?.extra as any)?.eas?.projectId ??
    (Constants as any).easConfig?.projectId;
  if (!projectId) {
    console.log('[push] No EAS projectId yet — push registration skipped.');
    return;
  }

  try {
    // Imported lazily: the module touches native Application APIs at load time.
    const Notifications = await import('expo-notifications');

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.post('/api/notifications/expo-token', { token, platform: Platform.OS });
    registered = true;
  } catch (e) {
    console.log('[push] Registration skipped:', e instanceof Error ? e.message : e);
  }
}
