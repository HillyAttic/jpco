import {
  classifyDrift,
  computeDriftSeconds,
  formatDrift,
  DRIFT_FLAG_SECONDS,
  DRIFT_HIGH_SECONDS,
} from '@/lib/time-drift';

const server = new Date('2026-01-15T10:00:00.000Z');

describe('computeDriftSeconds', () => {
  it('is negative when the device clock is behind', () => {
    expect(computeDriftSeconds(new Date('2026-01-15T09:00:00.000Z'), server)).toBe(-3600);
  });

  it('is positive when the device clock is ahead', () => {
    expect(computeDriftSeconds(new Date('2026-01-15T10:01:30.000Z'), server)).toBe(90);
  });

  it('is null when the client sent no usable time', () => {
    expect(computeDriftSeconds(null, server)).toBeNull();
    expect(computeDriftSeconds(new Date('not a date'), server)).toBeNull();
  });
});

describe('classifyDrift', () => {
  it('does not flag small drift', () => {
    expect(classifyDrift(0)).toEqual({ flagged: false, severity: 'ok' });
    expect(classifyDrift(DRIFT_FLAG_SECONDS - 1)).toEqual({ flagged: false, severity: 'ok' });
    expect(classifyDrift(-(DRIFT_FLAG_SECONDS - 1))).toEqual({ flagged: false, severity: 'ok' });
  });

  it('flags a couple of minutes in either direction', () => {
    expect(classifyDrift(DRIFT_FLAG_SECONDS)).toEqual({ flagged: true, severity: 'warning' });
    expect(classifyDrift(-DRIFT_FLAG_SECONDS)).toEqual({ flagged: true, severity: 'warning' });
    expect(classifyDrift(-(DRIFT_HIGH_SECONDS - 1))).toEqual({ flagged: true, severity: 'warning' });
  });

  it('marks ten minutes or more as high', () => {
    expect(classifyDrift(DRIFT_HIGH_SECONDS)).toEqual({ flagged: true, severity: 'high' });
    expect(classifyDrift(-3600)).toEqual({ flagged: true, severity: 'high' });
  });

  it('is unknown without a client time', () => {
    expect(classifyDrift(null)).toEqual({ flagged: false, severity: 'unknown' });
  });
});

describe('formatDrift', () => {
  it('describes the direction and size', () => {
    expect(formatDrift(-3600)).toBe('1h behind');
    expect(formatDrift(3900)).toBe('1h 5m ahead');
    expect(formatDrift(90)).toBe('1m 30s ahead');
    expect(formatDrift(45)).toBe('45s ahead');
    expect(formatDrift(0)).toBe('on time');
    expect(formatDrift(null)).toBe('no client time');
  });
});
