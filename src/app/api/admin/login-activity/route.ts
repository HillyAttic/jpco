import { NextRequest, NextResponse } from 'next/server';
import { withAdminAuth } from '@/lib/server-auth';
import { ErrorResponses } from '@/lib/api-error-handler';

/**
 * GET /api/admin/login-activity?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * Admin only. Defaults to the last 7 days. Returns at most 1000 newest events.
 */
export const GET = withAdminAuth(async (request: NextRequest) => {
  const params = new URL(request.url).searchParams;
  const endParam = params.get('endDate');
  const startParam = params.get('startDate');

  const end = endParam ? new Date(endParam) : new Date();
  if (isNaN(end.getTime())) return ErrorResponses.badRequest('Invalid endDate');
  if (endParam) end.setHours(23, 59, 59, 999);

  const start = startParam ? new Date(startParam) : new Date(end.getTime() - 7 * 86400000);
  if (isNaN(start.getTime())) return ErrorResponses.badRequest('Invalid startDate');
  if (start > end) return ErrorResponses.badRequest('startDate is after endDate');

  try {
    const { adminDb, adminAuth } = await import('@/lib/firebase-admin');
    const snapshot = await adminDb.collection('login_activity')
      .where('timestamp', '>=', start)
      .where('timestamp', '<=', end)
      .orderBy('timestamp', 'desc')
      .limit(1000)
      .get();

    const events = snapshot.docs.map((doc) => {
      const d: any = doc.data();
      return {
        id: doc.id,
        type: d.type,
        uid: d.uid,
        email: d.email,
        role: d.role,
        ip: d.ip,
        userAgent: d.userAgent,
        deviceId: d.deviceId || null,
        path: d.path,
        errorCode: d.errorCode,
        timestamp: d.timestamp?.toDate ? d.timestamp.toDate().toISOString() : null,
      };
    });

    // Every sign-in (web, PWA, mobile) updates Firebase Auth's lastSignInTime,
    // so listing Auth users surfaces accounts that have no audit rows yet.
    // ponytail: no per-user Firestore role lookup — custom claims are enough here.
    const accounts: { uid: string; email: string; role: string; lastSignIn: string }[] = [];
    try {
      let pageToken: string | undefined;
      do {
        const page = await adminAuth.listUsers(1000, pageToken);
        for (const user of page.users) {
          const lastSignIn = user.metadata.lastSignInTime ? new Date(user.metadata.lastSignInTime) : null;
          if (!lastSignIn || lastSignIn < start || lastSignIn > end) continue;
          accounts.push({
            uid: user.uid,
            email: user.email || user.uid,
            role: (user.customClaims?.role as string) || '',
            lastSignIn: lastSignIn.toISOString(),
          });
        }
        pageToken = page.pageToken;
      } while (pageToken);
    } catch (error) {
      // The audit trail is still useful if the Auth listing fails
      console.error('login activity: user listing failed:', error);
    }

    return NextResponse.json({ events, accounts, truncated: events.length === 1000 });
  } catch (error) {
    console.error('login activity fetch error:', error);
    return NextResponse.json({ error: 'Failed to load login activity' }, { status: 500 });
  }
});
