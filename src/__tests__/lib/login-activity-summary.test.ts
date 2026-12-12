/**
 * @jest-environment node
 */

import { signInRows, summarize } from '@/app/admin/login-activity/page';

const base = { uid: 'u1', email: 'e@example.com', role: 'employee' };

it('counts a sign-in once when audit rows are duplicated', () => {
  const rows = [1, 2, 3].map((n) => ({
    ...base, id: `row-${n}`, type: 'login', authTime: 1000,
    deviceId: 'phone-one', userAgent: 'Android 10; Chrome', timestamp: `2026-12-09T10:00:0${n}Z`,
  }));
  expect(summarize(rows as any)[0].logins).toBe(1);
});

it('counts distinct sign-ins separately', () => {
  const rows = [1000, 2000].map((authTime, n) => ({
    ...base, id: `row-${n}`, type: 'login', authTime,
    deviceId: 'phone-one', userAgent: 'Android 10; Chrome', timestamp: `2026-12-09T1${n}:00:00Z`,
  }));
  expect(summarize(rows as any)[0].logins).toBe(2);
});

it('pairs each device label with its own ID', () => {
  const rows = [
    { ...base, id: 'a', type: 'login', authTime: 1000, deviceId: 'phone-one', userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-A536E) Chrome/120', timestamp: '2026-12-09T10:00:00Z' },
    { ...base, id: 'b', type: 'login', authTime: 2000, deviceId: 'phone-two', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120', timestamp: '2026-12-09T11:00:00Z' },
  ];
  const [user] = summarize(rows as any);
  expect(user.deviceIds).toEqual(['phone-one', 'phone-two']);
  expect(user.devices[0]).toContain('SM-A536E');
  expect(user.devices[0]).toContain('#phone-o');
  expect(user.devices[1]).toContain('Windows 10/11');
  expect(user.devices[1]).toContain('#phone-t');
  expect(user.flagged).toBe(true);
});

it('keeps one row per real sign-in and drops rows logged long after auth_time', () => {
  const at = Math.floor(Date.parse('2026-12-09T10:00:00Z') / 1000);
  const row = (id: string, authTime: number, timestamp: string) =>
    ({ ...base, id, type: 'login', authTime, deviceId: 'phone-one', userAgent: 'Android 10; Chrome', timestamp });
  const rows = [
    row('a', at, '2026-12-09T10:00:05Z'),
    row('b', at, '2026-12-09T11:30:00Z'), // another instance's late duplicate
    row('c', at, '2026-12-09T10:00:20Z'), // duplicate
    row('d', at + 3600, '2026-12-09T11:00:10Z'), // a real later sign-in
  ];
  expect(signInRows(rows as any).map((e) => e.id)).toEqual(['a', 'd']);
});
