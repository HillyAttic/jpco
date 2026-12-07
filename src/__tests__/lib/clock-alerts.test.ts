import { findClockAlerts, type ClockEvent } from '@/lib/clock-alerts';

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
    event({ type: 'clock_in', deviceId: 'dev-a', timestamp: '2026-01-15T09:00:00.000Z' }),
    event({ type: 'clock_out', deviceId: 'dev-b', timestamp: '2026-01-15T18:00:00.000Z' }),
  ]);

  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toMatchObject({ severity: 'high', accounts: ['one@example.com'], date: '2026-01-15' });
  expect(alerts[0].detail).toMatch(/different devices/);
});

it('flags one device clocking in/out for several accounts', () => {
  const alerts = findClockAlerts([
    event({ uid: 'u1', email: 'one@example.com', deviceId: 'dev-a' }),
    event({ uid: 'u2', email: 'two@example.com', deviceId: 'dev-a' }),
  ]);

  expect(alerts).toHaveLength(1);
  expect(alerts[0].severity).toBe('high');
  expect(alerts[0].accounts).toEqual(['one@example.com', 'two@example.com']);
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
