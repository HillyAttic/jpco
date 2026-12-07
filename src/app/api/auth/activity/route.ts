import { NextRequest, NextResponse } from 'next/server';
import { ErrorResponses } from '@/lib/api-error-handler';

/**
 * Client-reported login events the server cannot see itself.
 * - login_failed: public (the caller has no token), email is validated and length-capped
 * - logout / clock_in / clock_out: require a valid token; the uid is taken from the token, never the body
 * Successful logins are NOT reported here — verifyAuthToken detects them from auth_time.
 */
// Unauthenticated callers may write at most FAIL_LIMIT failed-login rows per IP per minute.
// ponytail: in-memory, so the limit is per server instance — use a shared store behind multiple instances.
const FAIL_LIMIT = 20;
const failWindow = new Map<string, { count: number; until: number }>();

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return ErrorResponses.badRequest('Invalid JSON');
  }

  const { requestMeta, verifyAuthToken } = await import('@/lib/server-auth');
  const meta = requestMeta(request);
  let event: object;

  if (body?.type === 'login_failed') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) return ErrorResponses.badRequest('Invalid email');

    const now = Date.now();
    const window = failWindow.get(meta.ip || '') || { count: 0, until: now + 60000 };
    if (window.until < now) Object.assign(window, { count: 0, until: now + 60000 });
    if (++window.count > FAIL_LIMIT) return NextResponse.json({ success: true }); // drop silently
    if (failWindow.size > 10000) failWindow.clear();
    failWindow.set(meta.ip || '', window);

    event = {
      type: 'login_failed',
      uid: null,
      email,
      errorCode: String(body.errorCode || '').slice(0, 100),
      ...meta,
      timestamp: new Date(),
    };
  } else if (body?.type === 'logout' || body?.type === 'clock_in' || body?.type === 'clock_out') {
    const authResult = await verifyAuthToken(request);
    if (!authResult.success || !authResult.user) return ErrorResponses.unauthorized();

    event = {
      ...meta,
      type: body.type,
      uid: authResult.user.uid,
      email: authResult.user.email,
      role: authResult.user.claims.role,
      deviceId: meta.deviceId || (typeof body.deviceId === 'string' ? body.deviceId.slice(0, 64) : null),
      timestamp: new Date(),
    };
  } else {
    return ErrorResponses.badRequest('Unknown event type');
  }

  try {
    const { adminDb } = await import('@/lib/firebase-admin');
    await adminDb.collection('login_activity').add(event);
  } catch (error) {
    console.error('login activity write failed:', error);
  }
  return NextResponse.json({ success: true });
}
