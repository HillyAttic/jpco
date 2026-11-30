import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { ErrorResponses } from '@/lib/api-error-handler';
import { verifyAuthToken } from '@/lib/server-auth';

/**
 * POST /api/notifications/expo-token
 * Save the signed-in user's Expo push token (mobile app).
 */
export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyAuthToken(request);
    if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

    const { token, platform } = await request.json();
    if (!token || typeof token !== 'string') {
      return NextResponse.json({ error: 'token is required' }, { status: 400 });
    }
    // Only accept tokens issued by Expo.
    if (!token.startsWith('ExponentPushToken[') && !token.startsWith('ExpoPushToken[')) {
      return NextResponse.json({ error: 'Invalid Expo push token' }, { status: 400 });
    }

    await adminDb.collection('expoPushTokens').doc(authResult.user.uid).set(
      {
        token,
        platform: typeof platform === 'string' ? platform : 'unknown',
        updatedAt: new Date(),
      },
      { merge: true }
    );

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error saving Expo push token:', error);
    return NextResponse.json({ error: 'Failed to save push token' }, { status: 500 });
  }
}

/** DELETE /api/notifications/expo-token — remove on sign-out. */
export async function DELETE(request: NextRequest) {
  try {
    const authResult = await verifyAuthToken(request);
    if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

    await adminDb.collection('expoPushTokens').doc(authResult.user.uid).delete();
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting Expo push token:', error);
    return NextResponse.json({ error: 'Failed to delete push token' }, { status: 500 });
  }
}
