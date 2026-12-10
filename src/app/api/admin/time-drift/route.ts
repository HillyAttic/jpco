import { NextRequest, NextResponse } from 'next/server';
import { withAdminAuth } from '@/lib/server-auth';
import { ErrorResponses } from '@/lib/api-error-handler';

/**
 * GET /api/admin/time-drift?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * Admin only. Defaults to the last 30 days. Returns at most 2000 newest
 * clock in/out events with the server time and the time the device reported.
 */
export const GET = withAdminAuth(async (request: NextRequest) => {
  const params = new URL(request.url).searchParams;
  const endParam = params.get('endDate');
  const startParam = params.get('startDate');

  const end = endParam ? new Date(endParam) : new Date();
  if (isNaN(end.getTime())) return ErrorResponses.badRequest('Invalid endDate');
  if (endParam) end.setHours(23, 59, 59, 999);

  const start = startParam ? new Date(startParam) : new Date(end.getTime() - 30 * 86400000);
  if (isNaN(start.getTime())) return ErrorResponses.badRequest('Invalid startDate');
  if (start > end) return ErrorResponses.badRequest('startDate is after endDate');

  try {
    const { adminDb } = await import('@/lib/firebase-admin');
    const snapshot = await adminDb.collection('time_drift_logs')
      .where('serverTime', '>=', start)
      .where('serverTime', '<=', end)
      .orderBy('serverTime', 'desc')
      .limit(2000)
      .get();

    const iso = (v: any): string | null =>
      v?.toDate ? v.toDate().toISOString() : v instanceof Date ? v.toISOString() : null;

    const logs = snapshot.docs.map((doc) => {
      const d: any = doc.data();
      return {
        id: doc.id,
        uid: d.uid,
        email: d.email,
        role: d.role,
        action: d.action,
        ip: d.ip,
        userAgent: d.userAgent,
        deviceId: d.deviceId,
        recordId: d.recordId ?? null,
        serverTime: iso(d.serverTime),
        clientTime: iso(d.clientTime),
        driftSeconds: typeof d.driftSeconds === 'number' ? d.driftSeconds : null,
        flagged: !!d.flagged,
        severity: d.severity || 'unknown',
      };
    });

    // Display names live in the Firestore `users` collection.
    const names = new Map<string, string>();
    try {
      const uids = [...new Set(logs.map((l) => l.uid).filter(Boolean))] as string[];
      for (let i = 0; i < uids.length; i += 500) {
        const refs = uids.slice(i, i + 500).map((uid) => adminDb.collection('users').doc(uid));
        for (const doc of await adminDb.getAll(...refs)) {
          if (doc.exists) names.set(doc.id, (doc.data() as any).displayName || '');
        }
      }
    } catch (error) {
      // Names are a nicety; the audit trail is still useful without them
      console.error('time drift: profile lookup failed:', error);
    }

    return NextResponse.json({
      logs: logs.map((l) => ({ ...l, name: names.get(l.uid) || '' })),
      truncated: logs.length === 2000,
    });
  } catch (error) {
    console.error('time drift fetch error:', error);
    return NextResponse.json({ error: 'Failed to load time drift logs' }, { status: 500 });
  }
});
