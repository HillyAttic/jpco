import { adminDb } from '@/lib/firebase-admin';

/**
 * Send a push notification to a user's Expo push token (mobile app).
 * Tokens are stored in expoPushTokens/{uid} by POST /api/notifications/expo-token.
 * Never throws — callers already have FCM + Firestore work in flight.
 */
export async function sendExpoPush(
  userId: string,
  title: string,
  body: string,
  data?: { url?: string; type?: string; taskId?: string; [key: string]: any }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const tokenDoc = await adminDb.collection('expoPushTokens').doc(userId).get();
    const token = tokenDoc.data()?.token;
    if (!token) return { ok: false, error: 'No Expo push token' };

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        to: token,
        title,
        body,
        sound: 'default',
        priority: 'high',
        data: {
          url: data?.url ?? '/notifications',
          type: data?.type ?? 'general',
          taskId: data?.taskId,
        },
      }),
    });

    const payload: any = await res.json().catch(() => null);
    const ticket = payload?.data;
    const status = Array.isArray(ticket) ? ticket[0]?.status : ticket?.status;

    if (status === 'error') {
      const details = (Array.isArray(ticket) ? ticket[0] : ticket)?.details;
      if (details?.error === 'DeviceNotRegistered') {
        await adminDb.collection('expoPushTokens').doc(userId).delete();
        console.log(`[sendExpoPush] Removed unregistered token for ${userId}`);
      }
      return { ok: false, error: details?.error ?? 'Expo push rejected' };
    }

    return { ok: res.ok };
  } catch (error: any) {
    console.error(`[sendExpoPush] Failed for ${userId}:`, error?.message);
    return { ok: false, error: error?.message };
  }
}
