/**
 * @jest-environment node
 *
 * GET /api/admin/login-activity: accounts come from both the audit trail and
 * Firebase Auth's lastSignInTime, so PWA-only logins still appear.
 */

jest.mock('@/lib/firebase-admin', () => {
  const mocks = { verifyIdToken: jest.fn(), profileGet: jest.fn(), eventsGet: jest.fn(), listUsers: jest.fn(), getAll: jest.fn() };
  const query: any = {};
  query.where = () => query;
  query.orderBy = () => query;
  query.limit = () => query;
  query.get = () => mocks.eventsGet();
  const collection = () => ({ ...query, add: jest.fn(), doc: () => ({ get: mocks.profileGet }) });
  return {
    __esModule: true,
    __mocks: mocks,
    default: { auth: () => ({ verifyIdToken: mocks.verifyIdToken }) },
    adminAuth: { listUsers: mocks.listUsers },
    adminDb: { collection, getAll: mocks.getAll },
  };
});

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/login-activity/route';
import { invalidateProfileCache } from '@/lib/server-auth';

const { __mocks } = jest.requireMock('@/lib/firebase-admin') as any;
const { verifyIdToken, profileGet, eventsGet, listUsers, getAll } = __mocks;

const RANGE = '?startDate=2026-01-01&endDate=2026-01-31';

function request(query = RANGE) {
  return new NextRequest(`http://localhost/api/admin/login-activity${query}`, {
    headers: { authorization: 'Bearer test-token' },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  invalidateProfileCache('admin-uid');
  invalidateProfileCache('employee-uid');
  verifyIdToken.mockResolvedValue({ uid: 'admin-uid', email: 'admin@example.com' });
  profileGet.mockResolvedValue({ exists: true, data: () => ({ role: 'admin' }) });
  eventsGet.mockResolvedValue({ docs: [] });
  listUsers.mockResolvedValue({ users: [], pageToken: undefined });
  getAll.mockResolvedValue([]);
});

it('lists Auth accounts that signed in during the range, even with no audit rows', async () => {
  listUsers.mockResolvedValue({
    users: [
      { uid: 'in', email: 'in@example.com', customClaims: { role: 'employee' }, metadata: { lastSignInTime: '2026-01-15T10:00:00.000Z' } },
      { uid: 'out', email: 'out@example.com', customClaims: {}, metadata: { lastSignInTime: '2025-12-01T10:00:00.000Z' } },
      { uid: 'never', email: 'never@example.com', metadata: {} },
    ],
    pageToken: undefined,
  });
  getAll.mockResolvedValue([
    { id: 'in', exists: true, data: () => ({ displayName: 'In Person', role: 'employee' }) },
  ]);

  const response = await GET(request());
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(body.accounts).toEqual([
    { uid: 'in', email: 'in@example.com', role: 'employee', lastSignIn: '2026-01-15T10:00:00.000Z', name: 'In Person' },
  ]);
});

it('follows pagination so every account is considered', async () => {
  listUsers
    .mockResolvedValueOnce({ users: [{ uid: 'a', email: 'a@example.com', metadata: { lastSignInTime: '2026-01-10T10:00:00.000Z' } }], pageToken: 'next' })
    .mockResolvedValueOnce({ users: [{ uid: 'b', email: 'b@example.com', metadata: { lastSignInTime: '2026-01-11T10:00:00.000Z' } }], pageToken: undefined });

  const body = await (await GET(request())).json();
  expect(body.accounts.map((a: any) => a.uid)).toEqual(['a', 'b']);
});

it('still returns audit events when the Auth listing fails', async () => {
  listUsers.mockRejectedValue(new Error('auth unavailable'));
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

  const response = await GET(request());
  expect(response.status).toBe(200);
  expect((await response.json()).accounts).toEqual([]);
  spy.mockRestore();
});

it('rejects non-admin callers', async () => {
  verifyIdToken.mockResolvedValue({ uid: 'employee-uid', email: 'e@example.com' });
  profileGet.mockResolvedValue({ exists: true, data: () => ({ role: 'employee' }) });

  const response = await GET(request());
  expect(response.status).toBe(403);
  expect(listUsers).not.toHaveBeenCalled();
});
