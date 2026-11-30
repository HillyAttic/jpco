import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from './api';

let registered = false;

/**
 * Register the device's Expo push token with the panel backend.
 * Skipped until an EAS projectId exists — Expo can't mint a token without one.
 */
export async function registerPushToken() {
  if (registered || Platform.OS === 'web') return;

  const projectId =
    (Constants.expoConfig?.extra as any)?.eas?.projectId ??
    (Constants as any).easConfig?.projectId;
  if (!projectId) {
    console.log('[push] No EAS projectId yet — push registration skipped.');
    return;
  }

  try {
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
    // Expo Go on Android can't obtain a remote push token — expected until a dev build exists.
    console.log('[push] Registration skipped:', e instanceof Error ? e.message : e);
  }
}
