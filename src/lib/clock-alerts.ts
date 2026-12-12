/**
 * Detects device anomalies in clock in/out events and builds date-wise sessions:
 * - one account clocking in and out on different devices, or using several devices in a day
 * - one device clocking in/out for several accounts (a phone passed around)
 *
 * `deviceId` is a random id the PWA stores in localStorage and sends with each clock event.
 * It is a hint, not proof: storage can be cleared. Events without it fall back to the
 * user-agent, which cannot tell apart two phones of the same model.
 */

import { deviceLabel } from '@/lib/device-label';

export type ClockEvent = {
  type: string;
  uid: string | null;
  email: string | null;
  name?: string | null;
  userAgent: string | null;
  deviceId?: string | null;
  deviceModel?: string | null;
  recordId?: string | null;
  timestamp: string | null;
};

export type ClockAlert = {
  severity: 'high' | 'medium';
  date: string;
  accounts: string[];
  detail: string;
};

export type ClockMark = {
  time: string;
  device: string;
  deviceId: string | null;
};

export type ClockSession = {
  uid: string;
  email: string;
  account: string;
  date: string;
  clockIn: ClockMark | null;
  clockOut: ClockMark | null;
  mismatch: boolean;
};

/** Local calendar day (the admin's timezone), so a late-night clock in lands on the right date. */
function dayOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const deviceKey = (e: ClockEvent) => (e.deviceId ? `id:${e.deviceId}` : `ua:${e.userAgent || ''}`);

/** Display name when known, otherwise the email. */
const accountLabel = (e: ClockEvent) => e.name || e.email || e.uid!;

export function findClockAlerts(events: ClockEvent[]): ClockAlert[] {
  const clock = events.filter(
    (e) => (e.type === 'clock_in' || e.type === 'clock_out') && e.uid && e.timestamp
  );
  const alerts: ClockAlert[] = [];

  // One account, one day: in/out on different devices, or several devices
  const perAccount = new Map<string, ClockEvent[]>();
  for (const e of clock) {
    const key = `${e.uid}|${dayOf(e.timestamp!)}`;
    const list = perAccount.get(key);
    if (list) list.push(e);
    else perAccount.set(key, [e]);
  }
  for (const list of perAccount.values()) {
    const date = dayOf(list[0].timestamp!);
    const account = list.find((e) => e.name || e.email) || list[0];
    const inDevices = new Set(list.filter((e) => e.type === 'clock_in').map(deviceKey));
    const outDevices = new Set(list.filter((e) => e.type === 'clock_out').map(deviceKey));
    const devices = new Set([...inDevices, ...outDevices]);
    if (devices.size < 2) continue;

    const switched = inDevices.size > 0 && outDevices.size > 0 && [...inDevices].some((d) => !outDevices.has(d));
    alerts.push({
      severity: switched ? 'high' : 'medium',
      date,
      accounts: [accountLabel(account)],
      detail: switched
        ? 'Clocked in and clocked out from different devices'
        : `Used ${devices.size} different devices on the same day`,
    });
  }

  // One device, several accounts on the same day
  const perDevice = new Map<string, { date: string; accounts: Map<string, string> }>();
  for (const e of clock) {
    if (!e.deviceId) continue; // a user-agent alone is shared by every phone of the same model
    const date = dayOf(e.timestamp!);
    const key = `${date}|${e.deviceId}`;
    const entry = perDevice.get(key);
    if (entry) entry.accounts.set(e.uid!, accountLabel(e));
    else perDevice.set(key, { date, accounts: new Map([[e.uid!, accountLabel(e)]]) });
  }
  for (const { date, accounts } of perDevice.values()) {
    if (accounts.size < 2) continue;
    alerts.push({
      severity: 'high',
      date,
      accounts: [...accounts.values()],
      detail: `Same device clocked in/out for ${accounts.size} accounts`,
    });
  }

  return alerts.sort((a, b) => b.date.localeCompare(a.date) || (a.severity === 'high' ? -1 : 1));
}

const mark = (e: ClockEvent): ClockMark => ({
  time: e.timestamp!,
  device: deviceLabel(e.userAgent, e.deviceModel || ''),
  deviceId: e.deviceId || null,
});

export type AttendanceRecord = {
  id?: string;
  uid: string;
  clockIn: string;
  clockOut: string | null;
  deviceId?: string | null;
};

// The audit row uses server time, the attendance record keeps the client's timestamp, so
// allow for device clock drift and keep the row closest to the committed time.
const CLOCK_MATCH_MS = 10 * 60 * 1000;

/**
 * Keep only clock rows the attendance record confirms, and pick the row that belongs to it.
 * Rejected attempts (device binding, missing form) were historically written to the audit log
 * as clock events too. Rows are linked by `recordId` where present; for older rows the record's
 * bound `deviceId` outranks timestamp proximity, because an admin can move the recorded time
 * hours away from the row that actually created it. `createdAt`-style edits are why time alone
 * must not decide which row is the clock-in.
 * ponytail: a day with no attendance record loses its clock rows — re-add the join if records
 * are ever imported or deleted outside the attendance routes.
 */
export function confirmedClockEvents(events: ClockEvent[], records: AttendanceRecord[]): ClockEvent[] {
  const byDay = new Map<string, AttendanceRecord>();
  const byId = new Map<string, AttendanceRecord>();
  for (const r of records) {
    if (r.id) byId.set(r.id, r);
    byDay.set(`${r.uid}|${dayOf(r.clockIn)}`, r);
  }

  const kept: ClockEvent[] = [];
  const best = new Map<string, { event: ClockEvent; confirmed: boolean; delta: number }>();

  for (const e of events) {
    if (e.type !== 'clock_in' && e.type !== 'clock_out') {
      kept.push(e);
      continue;
    }
    if (!e.uid || !e.timestamp) continue;
    const day = dayOf(e.timestamp);
    const linked = e.recordId ? byId.get(e.recordId) : undefined;
    const record = linked || byDay.get(`${e.uid}|${day}`);
    if (!record) continue;
    const at = e.type === 'clock_in' ? record.clockIn : record.clockOut;
    if (!at) continue;

    const delta = Math.abs(Date.parse(e.timestamp) - Date.parse(at));
    const confirmed = !!linked || (!!record.deviceId && e.deviceId === record.deviceId);
    // Without a device match a legacy row must at least be near the committed time.
    if (!confirmed && delta > CLOCK_MATCH_MS) continue;

    const key = `${e.uid}|${day}|${e.type}`;
    const prev = best.get(key);
    if (!prev || (confirmed !== prev.confirmed ? confirmed : delta < prev.delta)) {
      best.set(key, { event: e, confirmed, delta });
    }
  }

  return [...kept, ...[...best.values()].map((b) => b.event)];
}

/** One row per account per day: which device clocked in, which clocked out. */
export function findClockSessions(events: ClockEvent[]): ClockSession[] {
  const clock = events.filter(
    (e) => (e.type === 'clock_in' || e.type === 'clock_out') && e.uid && e.timestamp
  );

  const byAccountDay = new Map<string, ClockEvent[]>();
  for (const e of clock) {
    const key = `${e.uid}|${dayOf(e.timestamp!)}`;
    const list = byAccountDay.get(key);
    if (list) list.push(e);
    else byAccountDay.set(key, [e]);
  }

  const sessions: ClockSession[] = [];
  for (const list of byAccountDay.values()) {
    list.sort((a, b) => a.timestamp!.localeCompare(b.timestamp!));
    const firstIn = list.find((e) => e.type === 'clock_in');
    const lastOut = [...list].reverse().find((e) => e.type === 'clock_out');
    const named = list.find((e) => e.name || e.email);

    sessions.push({
      uid: list[0].uid!,
      email: named?.email || '',
      account: accountLabel(named || list[0]),
      date: dayOf(list[0].timestamp!),
      clockIn: firstIn ? mark(firstIn) : null,
      clockOut: lastOut ? mark(lastOut) : null,
      mismatch: !!firstIn && !!lastOut && deviceKey(firstIn) !== deviceKey(lastOut),
    });
  }

  return sessions.sort((a, b) => b.date.localeCompare(a.date) || a.account.localeCompare(b.account));
}
