import { createHmac, timingSafeEqual } from 'crypto';

/**
 * One-device binding for attendance.
 *
 * At clock-in the server sets an HttpOnly, signed cookie naming the browser's
 * device id. Clock-out requires that cookie, so another device cannot clock the
 * account out even if it knows the device id — the signature is server-only.
 *
 * The secret is stable across deployments so a cookie survives until the day ends.
 */
const SECRET =
  process.env.DEVICE_BINDING_SECRET ||
  process.env.ENCRYPTION_KEY ||
  process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
  'jpcopanel-device-binding-dev';

export const DEVICE_COOKIE = 'att_bind';

const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function isDeviceId(value: unknown): value is string {
  return typeof value === 'string' && DEVICE_ID.test(value);
}

/** Attendance day in IST — the same day boundary `hasClockedInToday` uses. */
export function attendanceDay(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

const sign = (payload: string) => createHmac('sha256', SECRET).update(payload).digest('base64url');

export function createDeviceToken(uid: string, deviceId: string, day = attendanceDay()): string {
  const payload = `${uid}.${day}.${deviceId}`;
  return `${payload}.${sign(payload)}`;
}

export function readDeviceToken(token: string | undefined): { uid: string; day: string; deviceId: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;

  const [uid, day, deviceId, signature] = parts;
  if (!uid || !day || !isDeviceId(deviceId)) return null;

  const expected = Buffer.from(sign(`${uid}.${day}.${deviceId}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  return { uid, day, deviceId };
}
