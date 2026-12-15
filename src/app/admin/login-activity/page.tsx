'use client';

import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import * as Dialog from '@radix-ui/react-dialog';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { deviceLabel } from '@/lib/device-label';
import { authenticatedFetch } from '@/lib/api-client';
import { confirmedClockEvents, findClockAlerts, findClockSessions, type AttendanceRecord, type ClockMark } from '@/lib/clock-alerts';

type EventRow = {
  id: string;
  type: 'login' | 'ip_change' | 'activity' | 'logout' | 'login_failed' | 'clock_in' | 'clock_out';
  uid: string | null;
  email: string | null;
  name?: string;
  role?: string;
  ip: string | null;
  userAgent: string | null;
  deviceId?: string | null;
  deviceModel?: string | null;
  recordId?: string | null;
  authTime?: number | null;
  path?: string;
  errorCode?: string;
  timestamp: string | null;
};

type UserSummary = {
  key: string;
  uid: string;
  email: string;
  name: string;
  role: string;
  logins: number;
  failedLogins: number;
  devices: string[];
  deviceIds: string[];
  ips: string[];
  lastSeen: string;
  flagged: boolean;
  recorded: boolean;
};

/** Account from Firebase Auth: every sign-in updates lastSignInTime, PWA included. */
type AccountRow = {
  uid: string;
  email: string;
  name: string;
  role: string;
  lastSignIn: string;
};

const TYPE_LABEL: Record<EventRow['type'], string> = {
  login: 'Sign in',
  ip_change: 'IP changed',
  activity: 'Activity',
  logout: 'Logout',
  login_failed: 'Failed login',
  clock_in: 'Clock in',
  clock_out: 'Clock out',
};

const TYPE_CLASS: Record<EventRow['type'], string> = {
  login: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  ip_change: 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300',
  activity: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  logout: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  login_failed: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300',
  clock_in: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300',
  clock_out: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900 dark:text-cyan-300',
};

const inputClass = 'px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg dark:bg-gray-700 dark:text-white';
const cardClass = 'bg-white dark:bg-gray-800 p-4 rounded-lg shadow';

function toDateInput(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function summarize(events: EventRow[]): UserSummary[] {
  const users = new Map<string, UserSummary>();
  const seen = new Set<string>();
  const loginKeys = new Set<string>();
  for (const e of events) {
    if (!e.uid || seen.has(e.id)) continue;
    seen.add(e.id);
    let u = users.get(e.uid);
    if (!u) {
      u = { key: e.uid, uid: e.uid, email: e.email || e.uid, name: e.name || '', role: e.role || '', logins: 0, failedLogins: 0, devices: [], deviceIds: [], ips: [], lastSeen: '', flagged: false, recorded: true };
      users.set(e.uid, u);
    }
    // Repeated API calls and server restarts can log the same sign-in more than once.
    const loginKey = e.type === 'login' && e.authTime != null ? `${e.uid}|${e.authTime}` : null;
    if (e.type === 'login' && !loginKeys.has(loginKey ?? e.id)) {
      u.logins++;
      if (loginKey) loginKeys.add(loginKey);
    }
    // Key labels by device ID so two devices with the same user agent stay separate.
    if (e.deviceId && !u.deviceIds.includes(e.deviceId)) {
      u.deviceIds.push(e.deviceId);
      u.devices.push(`${deviceLabel(e.userAgent, e.deviceModel || '')} · #${e.deviceId.slice(0, 8)}`);
    }
    if (e.ip && !u.ips.includes(e.ip)) u.ips.push(e.ip);
    if (e.timestamp && e.timestamp > u.lastSeen) u.lastSeen = e.timestamp;
  }
  // Failed logins carry no uid, so attach them by email
  for (const e of events) {
    if (e.type !== 'login_failed' || !e.email) continue;
    const u = [...users.values()].find((x) => x.email.toLowerCase() === e.email!.toLowerCase());
    if (u) u.failedLogins++;
  }
  // IP changes are expected on mobile networks; only distinct device IDs mean devices.
  for (const u of users.values()) u.flagged = u.deviceIds.length > 1;
  return [...users.values()];
}

const SIGN_IN_WINDOW_MS = 10 * 60 * 1000;

/**
 * One row per real sign-in. A row counts as a sign-in only when it was logged close to the
 * token's auth_time; the same session can otherwise be logged again by another server
 * instance, or by a request made hours after signing in.
 */
export function signInRows(events: EventRow[]): EventRow[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    if (e.type !== 'login' || e.authTime == null) return true;
    if (!e.timestamp || Math.abs(Date.parse(e.timestamp) - e.authTime * 1000) > SIGN_IN_WINDOW_MS) return false;
    const key = `${e.uid}|${e.authTime}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Add accounts known only to Firebase Auth (no audit row yet), then sort. */
function mergeAccounts(summaries: UserSummary[], accounts: AccountRow[]): UserSummary[] {
  const byUid = new Map(summaries.map((u) => [u.uid, u]));
  for (const a of accounts) {
    const u = byUid.get(a.uid);
    if (u) {
      if (!u.name) u.name = a.name;
      if (!u.role) u.role = a.role;
      if (a.lastSignIn > u.lastSeen) u.lastSeen = a.lastSignIn;
    } else {
      byUid.set(a.uid, {
        key: a.uid, uid: a.uid, email: a.email, name: a.name, role: a.role, logins: 0, failedLogins: 0,
        devices: [], deviceIds: [], ips: [], lastSeen: a.lastSignIn, flagged: false, recorded: false,
      });
    }
  }
  return [...byUid.values()].sort(
    (a, b) => Number(b.flagged) - Number(a.flagged) || b.lastSeen.localeCompare(a.lastSeen)
  );
}

function ClockMarkCell({ mark }: { mark: ClockMark | null }) {
  if (!mark) return <span className="text-gray-400 dark:text-gray-500">—</span>;
  return (
    <div>
      <div>{new Date(mark.time).toLocaleTimeString()}</div>
      <div className="text-xs text-gray-500 dark:text-gray-400">
        {mark.device}
        {mark.deviceId && <span className="text-gray-400 dark:text-gray-500"> · #{mark.deviceId.slice(0, 8)}</span>}
      </div>
    </div>
  );
}

export default function LoginActivityPage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [clockEvents, setClockEvents] = useState<EventRow[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [email, setEmail] = useState('');
  const [uidFilter, setUidFilter] = useState('all');
  const [failedModalOpen, setFailedModalOpen] = useState(false);
  const [deviceLockDisabled, setDeviceLockDisabled] = useState(false);
  const [savingLock, setSavingLock] = useState(false);

  const load = async (f = from, t = to) => {
    const params = new URLSearchParams();
    if (f) params.set('startDate', f);
    if (t) params.set('endDate', t);
    try {
      setLoading(true);
      const { authenticatedFetch } = await import('@/lib/api-client');
      const response = await authenticatedFetch(`/api/admin/login-activity?${params}`);
      if (!response.ok) throw new Error(`API error (${response.status})`);
      const data = await response.json();
      setEvents(data.events || []);
      setClockEvents(data.clockEvents || []);
      setRecords(data.records || []);
      setAccounts(data.accounts || []);
      setTruncated(!!data.truncated);
    } catch (error) {
      console.error('Error loading login activity:', error);
      toast.error('Failed to load login activity');
    } finally {
      setLoading(false);
    }
  };

  const last30 = () => [toDateInput(new Date(Date.now() - 30 * 86400000)), toDateInput(new Date())] as const;

  useEffect(() => {
    const [f, t] = last30();
    setFrom(f);
    setTo(t);
    load(f, t);
    authenticatedFetch('/api/mis-config')
      .then((r) => r.json())
      .then((d) => { if (d.success && d.data) setDeviceLockDisabled(!!d.data.disableClockOutDeviceLock); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleDeviceLock = async () => {
    const next = !deviceLockDisabled;
    setSavingLock(true);
    try {
      const response = await authenticatedFetch('/api/mis-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disableClockOutDeviceLock: next }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || 'Failed to update clock-out lock');
      setDeviceLockDisabled(next);
      toast.success(next ? 'Clock-out device lock disabled' : 'Clock-out device lock enabled');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update clock-out lock');
    } finally {
      setSavingLock(false);
    }
  };

  // Include the separately fetched clock rows so older device IDs still count; the two
  // queries overlap, so keep one row per audit id.
  const clockSource = signInRows([...new Map([...events, ...clockEvents].map((e) => [e.id, e])).values()]);
  const users = mergeAccounts(summarize(clockSource), accounts);
  // Rows from before the audit fix include rejected attempts; trust only committed ones.
  const confirmed = confirmedClockEvents(clockSource, records);
  const clockAlerts = findClockAlerts(confirmed);
  const clockSessions = findClockSessions(confirmed);
  const visibleSessions = clockSessions.filter(
    (s) =>
      (uidFilter === 'all' || s.uid === uidFilter) &&
      (!email || s.email.toLowerCase().includes(email.toLowerCase()) || s.account.toLowerCase().includes(email.toLowerCase()))
  );
  const visible = clockSource.filter(
    (e) => (uidFilter === 'all' || e.uid === uidFilter) && (!email || (e.email || '').toLowerCase().includes(email.toLowerCase()))
  );
  const failedLogins = visible.filter((e) => e.type === 'login_failed');
  const flaggedCount = users.filter((u) => u.flagged).length;

  return (
    <div>
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">Login Activity</h1>
        <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">
          Every account sign-in per device and IP, including failed attempts and clock in/out. An account used from more than one unique device ID is flagged; IP changes alone are not.
        </p>
      </div>

      <div className={`${cardClass} mb-4 sm:mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3`}>
        <div>
          <div className="font-semibold text-gray-900 dark:text-white">
            Clock-out device lock: {deviceLockDisabled ? 'Disabled' : 'Enabled'}
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {deviceLockDisabled
              ? 'Anyone clocked in today can clock out from any device.'
              : 'Only the device that clocked in today can clock out.'}
          </p>
        </div>
        <button
          type="button"
          onClick={toggleDeviceLock}
          disabled={savingLock}
          className={`px-4 py-2 text-sm rounded-lg text-white transition disabled:opacity-50 ${
            deviceLockDisabled ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
          }`}
        >
          {savingLock ? 'Saving...' : deviceLockDisabled ? 'Enable clock-out lock' : 'Disable clock-out lock'}
        </button>
      </div>

      <div className={`${cardClass} mb-4 sm:mb-6`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} aria-label="To date" />
          <select value={uidFilter} onChange={(e) => setUidFilter(e.target.value)} className={inputClass} aria-label="Account">
            <option value="all">All accounts</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.name ? `${u.name} — ${u.email}` : u.email}
                {u.flagged ? ' ⚠' : ''}
              </option>
            ))}
          </select>
          <button
            onClick={() => { const [f, t] = last30(); setEmail(''); setUidFilter('all'); setFrom(f); setTo(t); load(f, t); }}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            Last 30 days
          </button>
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="search"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Filter by email..."
              className={`w-full pl-10 ${inputClass}`}
            />
          </div>
          <button onClick={() => load()} className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition">
            Apply
          </button>
        </div>
      </div>

      {truncated && (
        <p className="mb-4 text-sm text-orange-700 dark:text-orange-300">
          More than 1000 events in this range — only the newest 1000 are shown. Narrow the date range for complete counts.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-4 sm:mb-6">
        <div className={cardClass}>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{users.length}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">Active accounts</div>
        </div>
        <div className={cardClass}>
          <div className="text-2xl font-bold text-red-600 dark:text-red-400">{flaggedCount}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">Flagged (multiple device IDs)</div>
        </div>
        <button
          type="button"
          onClick={() => setFailedModalOpen(true)}
          className={`${cardClass} text-left transition cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700`}
        >
          <div className="text-2xl font-bold text-orange-600 dark:text-orange-400">{failedLogins.length}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">Failed login attempts</div>
          <div className="text-xs text-orange-600 dark:text-orange-400 mt-1">Click to view attempts</div>
        </button>
      </div>

      {loading ? (
        <div className={`${cardClass} p-12 text-center`}>
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-400">Loading login activity...</p>
        </div>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
            Device alerts {clockAlerts.length > 0 && <span className="text-red-600 dark:text-red-400">({clockAlerts.length})</span>}
          </h2>
          <div className={`${cardClass} p-0 overflow-x-auto mb-6`}>
            {clockAlerts.length === 0 ? (
              <p className="p-8 text-center text-gray-500 dark:text-gray-400">
                No device changes or shared devices detected in this range.
              </p>
            ) : (
              <table className="w-full text-sm text-left text-gray-700 dark:text-gray-200">
                <thead className="text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Account(s)</th>
                    <th className="px-4 py-3">Finding</th>
                    <th className="px-4 py-3">Severity</th>
                  </tr>
                </thead>
                <tbody>
                  {clockAlerts.map((a, i) => (
                    <tr key={`${a.date}-${a.accounts.join()}-${i}`} className="border-b border-gray-200 dark:border-gray-700">
                      <td className="px-4 py-3 whitespace-nowrap">{a.date}</td>
                      <td className="px-4 py-3">{a.accounts.join(', ')}</td>
                      <td className="px-4 py-3">{a.detail}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          a.severity === 'high'
                            ? 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300'
                            : 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300'
                        }`}>
                          {a.severity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <details className="mb-6">
            <summary className="text-lg font-semibold text-gray-900 dark:text-white mb-3 cursor-pointer">
              Clock in / out by device
            </summary>
            <div className={`${cardClass} p-0 overflow-x-auto`}>
              {visibleSessions.length === 0 ? (
                <p className="p-8 text-center text-gray-500 dark:text-gray-400">No clock in/out events in this range.</p>
              ) : (
                <table className="w-full text-sm text-left text-gray-700 dark:text-gray-200">
                  <thead className="text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Clock in</th>
                      <th className="px-4 py-3">Clock out</th>
                      <th className="px-4 py-3">Device match</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleSessions.map((s) => (
                      <tr key={`${s.uid}-${s.date}`} className="border-b border-gray-200 dark:border-gray-700">
                        <td className="px-4 py-3 whitespace-nowrap">{s.date}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{s.account}</div>
                          {s.email && s.email !== s.account && (
                            <div className="text-xs text-gray-500 dark:text-gray-400">{s.email}</div>
                          )}
                        </td>
                        <td className="px-4 py-3"><ClockMarkCell mark={s.clockIn} /></td>
                        <td className="px-4 py-3"><ClockMarkCell mark={s.clockOut} /></td>
                        <td className="px-4 py-3">
                          {s.mismatch ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300">
                              Different devices
                            </span>
                          ) : s.clockIn && s.clockOut ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300">
                              Same device
                            </span>
                          ) : (
                            <span className="text-gray-400 dark:text-gray-500">Incomplete</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </details>

          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Accounts</h2>
          <div className={`${cardClass} p-0 overflow-x-auto mb-6`}>
            <table className="w-full text-sm text-left text-gray-700 dark:text-gray-200">
              <thead className="text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <tr>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Sign-ins (recorded)</th>
                  <th className="px-4 py-3">Devices</th>
                  <th className="px-4 py-3">IP addresses</th>
                  <th className="px-4 py-3">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {users
                  .filter((u) => uidFilter === 'all' || u.uid === uidFilter)
                  .map((u) => (
                    <tr
                      key={u.uid}
                      onClick={() => setUidFilter(u.uid)}
                      className={`border-b border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 ${
                        uidFilter === u.uid ? 'bg-blue-50 dark:bg-blue-900/30' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium">{u.name || u.email}</div>
                        {u.name && <div className="text-xs text-gray-500 dark:text-gray-400">{u.email}</div>}
                        {u.flagged && <div className="text-xs text-orange-600 dark:text-orange-300">⚠ Multiple devices</div>}
                      </td>
                      <td className="px-4 py-3">{u.role}</td>
                      <td className="px-4 py-3">
                        {u.recorded ? u.logins : '—'}
                        {u.failedLogins > 0 && <span className="ml-1 text-red-600 dark:text-red-400">({u.failedLogins} failed)</span>}
                      </td>
                      <td className="px-4 py-3">
                        {u.devices.length ? u.devices.map((device, i) => (
                          <div key={u.deviceIds[i]}>
                            {device}
                          </div>
                        )) : '—'}
                      </td>
                      <td className="px-4 py-3">{u.ips.join(', ') || '—'}</td>
                      <td className="px-4 py-3">{u.lastSeen ? new Date(u.lastSeen).toLocaleString() : '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {users.length === 0 && <p className="p-8 text-center text-gray-500 dark:text-gray-400">No login activity in this range.</p>}
          </div>

          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Events</h2>
          <div className={`${cardClass} p-0 overflow-x-auto`}>
            <table className="w-full text-sm text-left text-gray-700 dark:text-gray-200">
              <thead className="text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id} className="border-b border-gray-200 dark:border-gray-700">
                    <td className="px-4 py-3 whitespace-nowrap">{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_CLASS[e.type]}`}>{TYPE_LABEL[e.type]}</span>
                    </td>
                    <td className="px-4 py-3">
                      {e.name && <div>{e.name}</div>}
                      <div className={e.name ? 'text-xs text-gray-500 dark:text-gray-400' : ''}>{e.email || '—'}</div>
                    </td>
                    <td className="px-4 py-3" title={e.userAgent || undefined}>
                      {deviceLabel(e.userAgent, e.deviceModel || '')}
                      {e.deviceId && <span className="text-gray-400 dark:text-gray-500"> · #{e.deviceId.slice(0, 8)}</span>}
                    </td>
                    <td className="px-4 py-3">{e.ip || '—'}</td>
                    <td className="px-4 py-3">{e.type === 'login_failed' ? e.errorCode : e.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && <p className="p-8 text-center text-gray-500 dark:text-gray-400">No events to show.</p>}
          </div>
        </>
      )}

      <Dialog.Root open={failedModalOpen} onOpenChange={setFailedModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-3xl max-h-[85vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-white p-6 shadow-xl dark:bg-gray-800">
            <Dialog.Title className="text-lg font-semibold text-gray-900 dark:text-white">
              Failed login attempts ({failedLogins.length})
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Who attempted to sign in, when, and why it failed.
            </Dialog.Description>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm text-left text-gray-700 dark:text-gray-200">
                <thead className="text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Account</th>
                    <th className="px-3 py-2">Device</th>
                    <th className="px-3 py-2">IP</th>
                    <th className="px-3 py-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {failedLogins.map((e) => (
                    <tr key={e.id} className="border-b border-gray-200 dark:border-gray-700">
                      <td className="px-3 py-3 whitespace-nowrap">{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</td>
                      <td className="px-3 py-3">
                        {e.name && <div>{e.name}</div>}
                        <div className={e.name ? 'text-xs text-gray-500 dark:text-gray-400' : ''}>{e.email || '—'}</div>
                      </td>
                      <td className="px-3 py-3" title={e.userAgent || undefined}>
                        {deviceLabel(e.userAgent, e.deviceModel || '')}
                        {e.deviceId && <span className="text-gray-400 dark:text-gray-500"> · #{e.deviceId.slice(0, 8)}</span>}
                      </td>
                      <td className="px-3 py-3">{e.ip || '—'}</td>
                      <td className="px-3 py-3 text-red-600 dark:text-red-400">{e.errorCode || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {failedLogins.length === 0 && <p className="py-8 text-center text-gray-500 dark:text-gray-400">No failed login attempts in this range.</p>}
            </div>
            <Dialog.Close className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Close
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
