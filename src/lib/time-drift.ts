/** Device clocks drift by seconds; a couple of minutes means someone changed it. */
export const DRIFT_FLAG_SECONDS = 120;
export const DRIFT_HIGH_SECONDS = 600;

export type DriftSeverity = 'ok' | 'warning' | 'high' | 'unknown';

export function computeDriftSeconds(clientTime: Date | null, serverTime: Date): number | null {
  if (!clientTime || isNaN(clientTime.getTime())) return null;
  return Math.round((clientTime.getTime() - serverTime.getTime()) / 1000);
}

/** Positive = device clock ahead of the server, negative = behind. */
export function classifyDrift(driftSeconds: number | null): { flagged: boolean; severity: DriftSeverity } {
  if (driftSeconds == null) return { flagged: false, severity: 'unknown' };
  const abs = Math.abs(driftSeconds);
  if (abs >= DRIFT_HIGH_SECONDS) return { flagged: true, severity: 'high' };
  if (abs >= DRIFT_FLAG_SECONDS) return { flagged: true, severity: 'warning' };
  return { flagged: false, severity: 'ok' };
}

/** "1h 5m behind", "1m 30s ahead", "on time", "no client time". */
export function formatDrift(driftSeconds: number | null): string {
  if (driftSeconds == null) return 'no client time';
  if (driftSeconds === 0) return 'on time';
  const abs = Math.abs(driftSeconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s || parts.length === 0) parts.push(`${s}s`);
  return `${parts.join(' ')} ${driftSeconds < 0 ? 'behind' : 'ahead'}`;
}
