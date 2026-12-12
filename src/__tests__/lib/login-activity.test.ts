/**
 * @jest-environment node
 *
 * Checks the login audit trail in verifyAuthToken: which requests write a row to `login_activity`.
 */

jest.mock('@/lib/firebase-admin', () => {
  const mocks = { verifyIdToken: jest.fn(), profileGet: jest.fn(), add: jest.fn() };
  return {
    __esModule: true,
    __mocks: mocks,
    default: { auth: () => ({ verifyIdToken: mocks.verifyIdToken }) },
    adminDb: {
      collection: () => ({
        add: (...args: any[]) => mocks.add(...args),
        doc: () => ({ get: mocks.profileGet }),
      }),
    },
  };
});

import { NextRequest } from 'next/server';
import { logClockEvent, verifyAuthToken } from '@/lib/server-auth';

const { __mocks } = jest.requireMock('@/lib/firebase-admin') as any;
const { verifyIdToken, profileGet, add } = __mocks;

const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile';
const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120';

// Fixed "now" so two calls in one test share a session unless a test says otherwise.
const NOW = Math.floor(Date.now() / 1000);

function call(path: string, ip: string, userAgent: string, authTime = NOW, deviceId = 'device-1234') {
  verifyIdToken.mockResolvedValue({ uid: `u${n}`, email: 'e@example.com', auth_time: authTime });
  const request = new NextRequest(`http://localhost${path}`, {
    headers: { authorization: 'Bearer t', 'x-forwarded-for': `${ip}, 10.0.0.1`, 'user-agent': userAgent, 'x-device-id': deviceId },
  });
  return verifyAuthToken(request);
}

let n = 0;
beforeEach(() => {
  jest.clearAllMocks();
  // Fresh account per test: the device memory in server-auth outlives a test
  verifyIdToken.mockResolvedValue({ uid: `u${++n}`, email: 'e@example.com', auth_time: 1000 });
  profileGet.mockResolvedValue({ exists: true, data: () => ({ role: 'employee' }) });
  add.mockResolvedValue({});
});

it('logs a fresh sign-in as a login', async () => {
  await call('/api/tasks', '1.1.1.1', PHONE);
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0][0]).toMatchObject({ type: 'login', uid: 'u1', email: 'e@example.com', ip: '1.1.1.1', userAgent: PHONE });
});

it('does not count a token reused on another device as another login', async () => {
  await call('/api/tasks', '1.1.1.1', PHONE);
  await call('/api/tasks', '2.2.2.2', LAPTOP);
  expect(add).toHaveBeenCalledTimes(2);
  expect(add.mock.calls[1][0]).toMatchObject({ type: 'ip_change', userAgent: LAPTOP });
});

it('separates devices that have the same user agent', async () => {
  const t = NOW;
  await call('/api/tasks', '1.1.1.1', PHONE, t, 'phone-one');
  await call('/api/tasks', '1.1.1.1', PHONE, t + 1, 'phone-two');
  expect(add).toHaveBeenCalledTimes(2);
  expect(add.mock.calls[1][0]).toMatchObject({ type: 'login', deviceId: 'phone-two' });
});

it('deduplicates repeated login writes for the same token', async () => {
  await call('/api/tasks', '1.1.1.1', PHONE);
  await call('/api/tasks', '1.1.1.1', LAPTOP);
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0][0].type).toBe('login');
});

it('logs a new sign-in on a known device, and an IP change', async () => {
  const t = NOW;
  await call('/api/tasks', '1.1.1.1', PHONE);
  await call('/api/tasks', '1.1.1.1', PHONE); // same session, same IP: silent
  await call('/api/tasks', '1.1.1.1', PHONE, t + 1);
  await call('/api/tasks', '1.1.1.1', PHONE, t + 2);
  await call('/api/tasks', '3.3.3.3', PHONE, t + 2);
  const types = add.mock.calls.map((c: any[]) => c[0].type);
  expect(types).toEqual(['login', 'login', 'login', 'ip_change']);
});

it('does not log a login for a session that signed in long ago', async () => {
  const old = NOW - 3600;
  await call('/api/tasks', '1.1.1.1', PHONE, old);
  await call('/api/tasks', '1.1.1.1', PHONE, old);
  expect(add).not.toHaveBeenCalled();
});

it('logs an IP change for the same long-lived session', async () => {
  const old = NOW - 3600;
  await call('/api/tasks', '1.1.1.1', PHONE, old); // first sighting is silent
  await call('/api/tasks', '2.2.2.2', PHONE, old);
  expect(add.mock.calls.map((c: any[]) => c[0].type)).toEqual(['ip_change']);
});

it('does not record a request to the clock endpoints until it commits', async () => {
  await call('/api/attendance/clock-in', '1.1.1.1', PHONE);
  await call('/api/attendance/clock-out', '1.1.1.1', PHONE);
  expect(add.mock.calls.map((c: any[]) => c[0].type)).toEqual(['login']);
});

it('records a committed clock event with its attendance record id', async () => {
  const request = new NextRequest('http://localhost/api/attendance/clock-in', {
    headers: { 'x-forwarded-for': '1.1.1.1', 'user-agent': PHONE, 'x-device-id': 'device-1234' },
  });
  await logClockEvent(request, 'u1', 'e@example.com', 'employee', 'clock_in', 'rec-1');
  expect(add).toHaveBeenCalledWith(expect.objectContaining({
    type: 'clock_in', recordId: 'rec-1', uid: 'u1', deviceId: 'device-1234', ip: '1.1.1.1',
  }));
});

it('still authenticates when the audit write fails', async () => {
  add.mockRejectedValue(new Error('firestore down'));
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  const result = await call('/api/tasks', '1.1.1.1', PHONE);
  expect(result.success).toBe(true);
  spy.mockRestore();
});
