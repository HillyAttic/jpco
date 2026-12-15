/**
 * @jest-environment node
 *
 * One-device binding: clock-in sets a signed device cookie, and clock-out is
 * rejected unless it comes from the device that clocked in.
 */

const mockLogClockEvent = jest.fn();
jest.mock('@/lib/server-auth', () => ({
  verifyAuthToken: jest.fn(),
  requestMeta: jest.fn(),
  logClockEvent: (...args: any[]) => mockLogClockEvent(...args),
}));

jest.mock('@/services/attendance-admin.service', () => ({
  attendanceAdminService: { clockIn: jest.fn(), clockOut: jest.fn(), getRecord: jest.fn() },
}));

jest.mock('@/services/mis-config.service', () => ({
  misConfigService: { getMISConfig: jest.fn() },
}));

jest.mock('@/services/form-submission.service', () => ({
  formSubmissionService: {},
}));

import { NextRequest } from 'next/server';
import { POST as clockIn } from '@/app/api/attendance/clock-in/route';
import { POST as clockOut } from '@/app/api/attendance/clock-out/route';
import { verifyAuthToken } from '@/lib/server-auth';
import { attendanceAdminService } from '@/services/attendance-admin.service';
import { misConfigService } from '@/services/mis-config.service';
import { createDeviceToken, DEVICE_COOKIE } from '@/lib/device-binding';

const UID = 'user-1';
const auth = verifyAuthToken as jest.Mock;
const service = attendanceAdminService as jest.Mocked<typeof attendanceAdminService>;

function request(path: string, body: unknown, cookie?: string) {
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

const record = { id: 'r1', employeeId: UID, clockIn: new Date(), breaks: [] };
const clockOutBody = { recordId: 'r1', timestamp: new Date().toISOString() };

beforeEach(() => {
  jest.clearAllMocks();
  auth.mockResolvedValue({
    success: true,
    user: { uid: UID, email: 'u@example.com', claims: { role: 'employee' } },
  });
  service.clockIn.mockResolvedValue({ id: 'r1' } as any);
  service.clockOut.mockResolvedValue({ id: 'r1' } as any);
  service.getRecord.mockResolvedValue({ ...record, deviceId: 'device-a' } as any);
  (misConfigService.getMISConfig as jest.Mock).mockResolvedValue(null);
});

it('sets a signed device cookie at clock-in', async () => {
  const response = await clockIn(request('/api/attendance/clock-in', { deviceId: 'device-a' }));
  expect(response.status).toBe(201);
  expect(response.headers.get('set-cookie')).toContain(`${DEVICE_COOKIE}=`);
  expect(service.clockIn).toHaveBeenCalledWith(expect.objectContaining({ deviceId: 'device-a' }));
  expect(mockLogClockEvent).toHaveBeenCalledWith(expect.anything(), UID, expect.anything(), 'employee', 'clock_in', 'r1');
});

it('allows clock-out from the device that clocked in', async () => {
  const cookie = `${DEVICE_COOKIE}=${createDeviceToken(UID, 'device-a')}`;
  const response = await clockOut(request('/api/attendance/clock-out', clockOutBody, cookie));

  expect(response.status).toBe(200);
  expect(service.clockOut).toHaveBeenCalledWith('r1', expect.objectContaining({ deviceId: 'device-a' }));
});

it('rejects clock-out from a different device', async () => {
  const cookie = `${DEVICE_COOKIE}=${createDeviceToken(UID, 'device-b')}`;
  const response = await clockOut(request('/api/attendance/clock-out', clockOutBody, cookie));

  expect(response.status).toBe(403);
  expect(service.clockOut).not.toHaveBeenCalled();
  expect(mockLogClockEvent).not.toHaveBeenCalled();
});

it('rejects clock-out without the device cookie', async () => {
  const response = await clockOut(request('/api/attendance/clock-out', clockOutBody));
  expect(response.status).toBe(403);
  expect(service.clockOut).not.toHaveBeenCalled();
});

it('allows clock-out from a different device when the admin disabled the lock', async () => {
  (misConfigService.getMISConfig as jest.Mock).mockResolvedValue({ disableClockOutDeviceLock: true });
  const response = await clockOut(request('/api/attendance/clock-out', clockOutBody));
  expect(response.status).toBe(200);
  expect(service.clockOut).toHaveBeenCalled();
});

it('allows clock-out for records made before binding existed, and stamps the device', async () => {
  service.getRecord.mockResolvedValue({ ...record } as any);
  const cookie = `${DEVICE_COOKIE}=${createDeviceToken(UID, 'device-a')}`;
  const response = await clockOut(request('/api/attendance/clock-out', clockOutBody, cookie));

  expect(response.status).toBe(200);
  expect(service.clockOut).toHaveBeenCalledWith('r1', expect.objectContaining({ deviceId: 'device-a' }));
});

it('rejects clocking in for another user', async () => {
  const response = await clockIn(
    request('/api/attendance/clock-in', { deviceId: 'device-a', employeeId: 'someone-else' })
  );
  expect(response.status).toBe(403);
  expect(service.clockIn).not.toHaveBeenCalled();
});
