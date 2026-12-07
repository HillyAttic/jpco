import { attendanceDay, createDeviceToken, isDeviceId, readDeviceToken } from '@/lib/device-binding';

it('round-trips a signed device token', () => {
  const token = createDeviceToken('uid-1', 'device-a', '2026-01-15');
  expect(readDeviceToken(token)).toEqual({ uid: 'uid-1', day: '2026-01-15', deviceId: 'device-a' });
});

it('rejects a token whose device id was swapped', () => {
  const token = createDeviceToken('uid-1', 'device-a', '2026-01-15');
  const tampered = token.replace('device-a', 'device-b');
  expect(readDeviceToken(tampered)).toBeNull();
});

it('rejects malformed and unsigned tokens', () => {
  expect(readDeviceToken(undefined)).toBeNull();
  expect(readDeviceToken('uid-1.2026-01-15.device-a')).toBeNull();
  expect(readDeviceToken('uid-1.2026-01-15.device-a.not-a-signature')).toBeNull();
});

it('validates device ids and formats the IST day', () => {
  expect(isDeviceId('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
  expect(isDeviceId('short')).toBe(false);
  expect(isDeviceId('has space')).toBe(false);
  expect(attendanceDay(new Date('2026-01-15T20:00:00.000Z'))).toBe('2026-01-16'); // 01:30 IST
});
