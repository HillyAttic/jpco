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

    // Display names and the authoritative role live in the Firestore `users` collection.
    // One batched read covers every account and every uid seen in the events.
    const profiles = new Map<string, { name: string; role: string }>();
    try {
      const uids = [...new Set([...events.map((e) => e.uid), ...accounts.map((a) => a.uid)].filter(Boolean))] as string[];
      for (let i = 0; i < uids.length; i += 500) {
        const refs = uids.slice(i, i + 500).map((uid) => adminDb.collection('users').doc(uid));
        for (const doc of await adminDb.getAll(...refs)) {
          if (!doc.exists) continue;
          const d: any = doc.data();
          profiles.set(doc.id, { name: d.displayName || '', role: d.role || '' });
        }
      }
    } catch (error) {
      // Names are a nicety; the audit trail is still useful without them
      console.error('login activity: profile lookup failed:', error);
    }

    const eventsWithNames = events.map((e) => ({ ...e, name: (e.uid && profiles.get(e.uid)?.name) || '' }));
    const accountsWithNames = accounts.map((a) => ({
      ...a,
      name: profiles.get(a.uid)?.name || '',
      role: profiles.get(a.uid)?.role || a.role,
    }));

    return NextResponse.json({ events: eventsWithNames, accounts: accountsWithNames, truncated: events.length === 1000 });
  } catch (error) {
    console.error('login activity fetch error:', error);
    return NextResponse.json({ error: 'Failed to load login activity' }, { status: 500 });
  }
});
