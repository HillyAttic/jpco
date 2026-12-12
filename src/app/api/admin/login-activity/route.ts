import { NextRequest, NextResponse } from 'next/server';
import { withAdminAuth } from '@/lib/server-auth';
import { ErrorResponses } from '@/lib/api-error-handler';

/**
 * GET /api/admin/login-activity?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * Admin only. Defaults to the last 7 days. Returns at most 1000 newest events,
 * plus every clock in/out event in the range (up to 5000) for the device alerts.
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

    const toEvent = (doc: any) => {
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
        deviceModel: d.deviceModel || null,
        recordId: d.recordId || null,
        authTime: d.authTime ?? null,
        path: d.path,
        errorCode: d.errorCode,
        timestamp: d.timestamp?.toDate ? d.timestamp.toDate().toISOString() : null,
      };
    };

    const events = snapshot.docs.map(toEvent);

    // Activity rows are logged every few minutes and crowd clock events out of the
    // newest-1000 window, hiding older dates from the device alerts. Query them apart.
    let clockEvents: ReturnType<typeof toEvent>[] = [];
    try {
      const clockSnapshot = await adminDb.collection('login_activity')
        .where('type', 'in', ['clock_in', 'clock_out'])
        .where('timestamp', '>=', start)
        .where('timestamp', '<=', end)
        .orderBy('timestamp', 'desc')
        .limit(5000)
        .get();
      clockEvents = clockSnapshot.docs.map(toEvent);
    } catch (error) {
      // Missing composite index (type + timestamp) falls back to the old newest-1000 view
      console.error('login activity: clock query failed:', error);
    }

    // Clock rows logged before the fix include rejected attempts (device binding, missing
    // form), so the page checks each clock event against the attendance record it claims.
    const records: { id: string; uid: string; clockIn: string; clockOut: string | null; deviceId: string | null }[] = [];
    try {
      const attendance = await adminDb.collection('attendance-records')
        .where('clockIn', '>=', start)
        .where('clockIn', '<=', end)
        .limit(5000)
        .get();
      for (const doc of attendance.docs) {
        const d: any = doc.data();
        const clockIn = d.clockIn?.toDate?.();
        if (!clockIn) continue;
        records.push({
          id: doc.id,
          uid: d.employeeId,
          clockIn: clockIn.toISOString(),
          clockOut: d.clockOut?.toDate?.().toISOString() ?? null,
          deviceId: d.deviceId || null,
        });
      }
    } catch (error) {
      // The audit trail is still useful without the attendance check
      console.error('login activity: attendance lookup failed:', error);
    }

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
      const uids = [...new Set([...events.map((e) => e.uid), ...clockEvents.map((e) => e.uid), ...accounts.map((a) => a.uid)].filter(Boolean))] as string[];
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
    const clockEventsWithNames = clockEvents.map((e) => ({ ...e, name: (e.uid && profiles.get(e.uid)?.name) || '' }));
    const accountsWithNames = accounts.map((a) => ({
      ...a,
      name: profiles.get(a.uid)?.name || '',
      role: profiles.get(a.uid)?.role || a.role,
    }));

    return NextResponse.json({
      events: eventsWithNames,
      clockEvents: clockEventsWithNames,
      records,
      accounts: accountsWithNames,
      truncated: events.length === 1000,
    });
  } catch (error) {
    console.error('login activity fetch error:', error);
    return NextResponse.json({ error: 'Failed to load login activity' }, { status: 500 });
  }
});
