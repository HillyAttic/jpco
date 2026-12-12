import { confirmedClockEvents, findClockAlerts, findClockSessions, type ClockEvent } from '@/lib/clock-alerts';

function event(overrides: Partial<ClockEvent>): ClockEvent {
  return {
    type: 'clock_in',
    uid: 'u1',
    email: 'one@example.com',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120',
    deviceId: 'dev-a',
    timestamp: '2026-01-15T09:00:00.000Z',
    ...overrides,
  };
}

it('flags an account that clocks in and out from different devices', () => {
  const alerts = findClockAlerts([
    event({ type: 'clock_in', deviceId: 'dev-a', name: 'One Person', timestamp: '2026-01-15T09:00:00.000Z' }),
    event({ type: 'clock_out', deviceId: 'dev-b', name: 'One Person', timestamp: '2026-01-15T18:00:00.000Z' }),
  ]);

  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toMatchObject({ severity: 'high', accounts: ['One Person'], date: '2026-01-15' });
  expect(alerts[0].detail).toMatch(/different devices/);
});

it('flags one device clocking in/out for several accounts, by name', () => {
  const alerts = findClockAlerts([
    event({ uid: 'u1', email: 'one@example.com', name: 'One Person', deviceId: 'dev-a' }),
    event({ uid: 'u2', email: 'two@example.com', name: 'Two Person', deviceId: 'dev-a' }),
  ]);

  expect(alerts).toHaveLength(1);
  expect(alerts[0].severity).toBe('high');
  expect(alerts[0].accounts).toEqual(['One Person', 'Two Person']);
  expect(alerts[0].detail).toMatch(/2 accounts/);
});

it('stays quiet when the same account uses the same device', () => {
  expect(findClockAlerts([
    event({ type: 'clock_in', deviceId: 'dev-a' }),
    event({ type: 'clock_out', deviceId: 'dev-a', timestamp: '2026-01-15T18:00:00.000Z' }),
  ])).toEqual([]);
});

it('falls back to the user-agent for events recorded before device ids existed', () => {
  const alerts = findClockAlerts([
    event({ type: 'clock_in', deviceId: null, userAgent: 'phone-ua', timestamp: '2026-01-15T09:00:00.000Z' }),
    event({ type: 'clock_out', deviceId: null, userAgent: 'laptop-ua', timestamp: '2026-01-15T18:00:00.000Z' }),
  ]);

  expect(alerts).toHaveLength(1);
  expect(alerts[0].detail).toMatch(/different devices/);
});

const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

it('builds one date-wise session per account with the device used at each end', () => {
  const sessions = findClockSessions([
    event({ type: 'clock_in', name: 'One Person', deviceId: 'dev-a', timestamp: '2026-01-15T09:00:00.000Z' }),
    event({ type: 'clock_out', name: 'One Person', deviceId: 'dev-b', userAgent: WINDOWS_UA, timestamp: '2026-01-15T18:00:00.000Z' }),
  ]);

  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({ account: 'One Person', date: '2026-01-15', mismatch: true });
  expect(sessions[0].clockIn?.device).toContain('Android');
  expect(sessions[0].clockOut?.device).toContain('Windows');
});

it('marks same-device sessions and leaves an incomplete session when there is no clock-out', () => {
  const sessions = findClockSessions([
    event({ type: 'clock_in', deviceId: 'dev-a', timestamp: '2026-01-15T09:00:00.000Z' }),
    event({ type: 'clock_out', deviceId: 'dev-a', timestamp: '2026-01-15T18:00:00.000Z' }),
    event({ uid: 'u2', email: 'two@example.com', type: 'clock_in', deviceId: 'dev-c', timestamp: '2026-01-16T09:00:00.000Z' }),
  ]);

  expect(sessions.find((s) => s.uid === 'u1')!.mismatch).toBe(false);
  expect(sessions.find((s) => s.uid === 'u2')!.clockOut).toBeNull();
});

const record = (overrides: Partial<{ id: string; uid: string; clockIn: string; clockOut: string | null; deviceId: string | null }>) => ({
  uid: 'u1',
  clockIn: '2026-01-15T09:00:01.000Z',
  clockOut: '2026-01-15T18:00:02.000Z' as string | null,
  ...overrides,
});

it('drops a clock-out the attendance record never committed', () => {
  const confirmed = confirmedClockEvents([
    event({ type: 'clock_in', timestamp: '2026-01-15T09:00:01.500Z' }),
    event({ type: 'clock_out', deviceId: 'dev-b', timestamp: '2026-01-15T18:00:00.000Z' }),
  ], [record({ clockOut: null })]);

  expect(confirmed.map((e) => e.type)).toEqual(['clock_in']);
  expect(findClockSessions(confirmed)[0].clockOut).toBeNull();
  expect(findClockAlerts(confirmed)).toEqual([]);
});

it('keeps the clock row closest to the committed time and drops unconfirmed ones', () => {
  const confirmed = confirmedClockEvents([
    event({ type: 'clock_out', deviceId: 'dev-a', timestamp: '2026-01-15T18:00:03.000Z' }),
    event({ type: 'clock_out', deviceId: 'dev-b', timestamp: '2026-01-15T18:05:00.000Z' }),
  ], [record({ clockOut: '2026-01-15T18:00:02.000Z' })]);

  expect(confirmed).toHaveLength(1);
  expect(confirmed[0].deviceId).toBe('dev-a');
});

it('drops clock rows for a day with no attendance record', () => {
  expect(confirmedClockEvents([event({})], [])).toEqual([]);
});

it('pairs an edited record by its bound device, not by the nearest clock row', () => {
  const confirmed = confirmedClockEvents([
    // A failed morning attempt, 23s from the time an admin typed into the record.
    event({ type: 'clock_in', deviceId: 'dev-a', timestamp: '2026-01-15T04:48:23.000Z' }),
    // The real clock-in, hours from the hand-edited time but on the record's own device.
    event({ type: 'clock_in', deviceId: 'dev-b', timestamp: '2026-01-15T11:35:30.000Z' }),
    // A rejected clock-out attempt on the same device.
    event({ type: 'clock_out', deviceId: 'dev-b', timestamp: '2026-01-15T11:13:27.000Z' }),
    event({ type: 'clock_out', deviceId: 'dev-b', timestamp: '2026-01-15T11:36:55.000Z' }),
  ], [record({ clockIn: '2026-01-15T04:48:00.000Z', clockOut: '2026-01-15T11:36:55.000Z', deviceId: 'dev-b' })]);

  expect(confirmed.find((e) => e.type === 'clock_in')!.timestamp).toBe('2026-01-15T11:35:30.000Z');
  expect(confirmed.find((e) => e.type === 'clock_out')!.timestamp).toBe('2026-01-15T11:36:55.000Z');
});

it('trusts a row linked to the record id even when the times were edited', () => {
  const confirmed = confirmedClockEvents([
    event({ type: 'clock_in', deviceId: 'dev-a', recordId: 'r1', timestamp: '2026-01-15T02:00:00.000Z' }),
  ], [record({ id: 'r1', clockIn: '2026-01-15T09:00:00.000Z', deviceId: 'dev-b' })]);

  expect(confirmed).toHaveLength(1);
  expect(confirmed[0].deviceId).toBe('dev-a');
});
