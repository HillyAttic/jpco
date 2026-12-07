/**
 * @jest-environment node
 *
 * POST /api/auth/activity: clock in/out events are attributed to the token's
 * user, never to the request body, and require authentication.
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
import { POST } from '@/app/api/auth/activity/route';
import { invalidateProfileCache } from '@/lib/server-auth';

const { __mocks } = jest.requireMock('@/lib/firebase-admin') as any;
const { verifyIdToken, profileGet, add } = __mocks;

function request(body: unknown, authorized = true) {
  return new NextRequest('http://localhost/api/auth/activity', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': '1.1.1.1',
      'user-agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile',
      ...(authorized ? { authorization: 'Bearer test-token' } : {}),
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  invalidateProfileCache('user-1');
  verifyIdToken.mockResolvedValue({ uid: 'user-1', email: 'u@example.com' });
  profileGet.mockResolvedValue({ exists: true, data: () => ({ role: 'employee' }) });
  add.mockResolvedValue({});
});

it.each(['clock_in', 'clock_out'] as const)('records %s with the token user and request meta', async (type) => {
  const response = await POST(request({ type, uid: 'spoofed-uid', deviceId: 'dev-1' }));
  expect(response.status).toBe(200);

  const clockRow = add.mock.calls.map((c: any[]) => c[0]).find((row: any) => row.type === type);
  expect(clockRow).toMatchObject({ uid: 'user-1', email: 'u@example.com', role: 'employee', ip: '1.1.1.1', deviceId: 'dev-1' });
});

it('rejects clock events without a token', async () => {
  const response = await POST(request({ type: 'clock_in' }, false));
  expect(response.status).toBe(401);
  expect(add).not.toHaveBeenCalled();
});

it('rejects unknown event types', async () => {
  const response = await POST(request({ type: 'nope' }));
  expect(response.status).toBe(400);
});
