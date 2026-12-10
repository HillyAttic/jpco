import type { NextRequest } from 'next/server';
import { classifyDrift, computeDriftSeconds } from '@/lib/time-drift';

/**
 * Observation-only record of server time vs the timestamp the device sent.
 * Never throws: attendance must keep working if this write fails.
 */
export async function logTimeDrift(input: {
  request: NextRequest;
  uid: string;
  email: string | null;
  role: string;
  action: 'clock_in' | 'clock_out';
  clientTimestamp: unknown;
  recordId?: string | null;
}): Promise<void> {
  try {
    const serverTime = new Date();
    const clientTime =
      input.clientTimestamp == null
        ? null
        : new Date(input.clientTimestamp as string | number | Date);
    const driftSeconds = computeDriftSeconds(clientTime, serverTime);
    const { flagged, severity } = classifyDrift(driftSeconds);

    const { requestMeta } = await import('@/lib/server-auth');
    const { adminDb } = await import('@/lib/firebase-admin');
    const { Timestamp } = await import('firebase-admin/firestore');

    await adminDb.collection('time_drift_logs').add({
      ...requestMeta(input.request),
      uid: input.uid,
      email: input.email,
      role: input.role,
      action: input.action,
      recordId: input.recordId ?? null,
      serverTime: Timestamp.fromDate(serverTime),
      clientTime: driftSeconds == null ? null : Timestamp.fromDate(clientTime!),
      driftSeconds,
      flagged,
      severity,
    });
  } catch (error) {
    console.error('time drift log failed:', error);
  }
}
