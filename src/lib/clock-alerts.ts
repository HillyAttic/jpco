/**
 * Detects device anomalies in clock in/out events:
 * - one account clocking in and out on different devices, or using several devices in a day
 * - one device clocking in/out for several accounts (a phone passed around)
 *
 * `deviceId` is a random id the PWA stores in localStorage and sends with each clock event.
 * It is a hint, not proof: storage can be cleared. Events without it fall back to the
 * user-agent, which cannot tell apart two phones of the same model.
 */

export type ClockEvent = {
  type: string;
  uid: string | null;
  email: string | null;
  userAgent: string | null;
  deviceId?: string | null;
  timestamp: string | null;
};

export type ClockAlert = {
  severity: 'high' | 'medium';
  date: string;
  accounts: string[];
  detail: string;
};

/** Local calendar day (the admin's timezone), so a late-night clock in lands on the right date. */
function dayOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const deviceKey = (e: ClockEvent) => (e.deviceId ? `id:${e.deviceId}` : `ua:${e.userAgent || ''}`);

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
    const account = list.find((e) => e.email)?.email || list[0].uid!;
    const inDevices = new Set(list.filter((e) => e.type === 'clock_in').map(deviceKey));
    const outDevices = new Set(list.filter((e) => e.type === 'clock_out').map(deviceKey));
    const devices = new Set([...inDevices, ...outDevices]);
    if (devices.size < 2) continue;

    const switched = inDevices.size > 0 && outDevices.size > 0 && [...inDevices].some((d) => !outDevices.has(d));
    alerts.push({
      severity: switched ? 'high' : 'medium',
      date,
      accounts: [account],
      detail: switched
        ? 'Clocked in and clocked out from different devices'
        : `Used ${devices.size} different devices on the same day`,
    });
  }

  // One device, several accounts on the same day
  const perDevice = new Map<string, { date: string; accounts: Set<string> }>();
  for (const e of clock) {
    if (!e.deviceId) continue; // a user-agent alone is shared by every phone of the same model
    const date = dayOf(e.timestamp!);
    const key = `${date}|${e.deviceId}`;
    const account = e.email || e.uid!;
    const entry = perDevice.get(key);
    if (entry) entry.accounts.add(account);
    else perDevice.set(key, { date, accounts: new Set([account]) });
  }
  for (const { date, accounts } of perDevice.values()) {
    if (accounts.size < 2) continue;
    alerts.push({
      severity: 'high',
      date,
      accounts: [...accounts],
      detail: `Same device clocked in/out for ${accounts.size} accounts`,
    });
  }

  return alerts.sort((a, b) => b.date.localeCompare(a.date) || (a.severity === 'high' ? -1 : 1));
}
