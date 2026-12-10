'use client';

import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { deviceLabel } from '@/lib/device-label';
import { formatDrift, type DriftSeverity } from '@/lib/time-drift';

type LogRow = {
  id: string;
  uid: string;
  email: string | null;
  name?: string;
  role?: string;
  action: 'clock_in' | 'clock_out';
  ip: string | null;
  userAgent: string | null;
  deviceId: string | null;
  recordId: string | null;
  serverTime: string | null;
  clientTime: string | null;
  driftSeconds: number | null;
  flagged: boolean;
  severity: DriftSeverity;
};

const IST = 'Asia/Kolkata';

function fmt(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: IST,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

const SEVERITY_CLASS: Record<DriftSeverity, string> = {
  ok: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  warning: 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300',
  high: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300',
  unknown: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
};

const SEVERITY_LABEL: Record<DriftSeverity, string> = {
  ok: 'On time',
  warning: 'Flagged',
  high: 'High',
  unknown: 'No client time',
};

const inputClass = 'px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg dark:bg-gray-700 dark:text-white';
const cardClass = 'bg-white dark:bg-gray-800 p-4 rounded-lg shadow';

function toDateInput(d: Date) {
  return d.toISOString().slice(0, 10);
}

export default function TimeDriftPage() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [email, setEmail] = useState('');
  const [uidFilter, setUidFilter] = useState('all');
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  const load = async (f = from, t = to) => {
    const params = new URLSearchParams();
    if (f) params.set('startDate', f);
    if (t) params.set('endDate', t);
    try {
      setLoading(true);
      const { authenticatedFetch } = await import('@/lib/api-client');
      const response = await authenticatedFetch(`/api/admin/time-drift?${params}`);
      if (!response.ok) throw new Error(`API error (${response.status})`);
      const data = await response.json();
      setLogs(data.logs || []);
      setTruncated(!!data.truncated);
    } catch (error) {
      console.error('Error loading time drift logs:', error);
      toast.error('Failed to load time drift logs');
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const accountMap = new Map<string, { uid: string; email: string; name: string; flagged: boolean }>();
  for (const l of logs) {
    if (!l.uid) continue;
    const a = accountMap.get(l.uid) || { uid: l.uid, email: l.email || l.uid, name: l.name || '', flagged: false };
    if (l.flagged) a.flagged = true;
    if (!a.name && l.name) a.name = l.name;
    accountMap.set(l.uid, a);
  }
  const accounts = [...accountMap.values()];

  const visible = logs.filter(
    (l) =>
      (uidFilter === 'all' || l.uid === uidFilter) &&
      (!flaggedOnly || l.flagged) &&
      (!email ||
        (l.email || '').toLowerCase().includes(email.toLowerCase()) ||
        (l.name || '').toLowerCase().includes(email.toLowerCase()))
  );

  const flaggedCount = visible.filter((l) => l.flagged).length;
  const highCount = visible.filter((l) => l.severity === 'high').length;
  const flaggedAccounts = new Set(visible.filter((l) => l.flagged).map((l) => l.uid)).size;
  const maxDrift = visible.reduce<number | null>(
    (max, l) => (l.driftSeconds == null ? max : Math.max(max ?? 0, Math.abs(l.driftSeconds))),
    null
  );

  return (
    <div>
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">Time Drift</h1>
        <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">
          Clock in/out events with the real server time next to the time the device reported.
          A device whose clock was changed shows a difference here; more than 2 minutes is flagged,
          more than 10 minutes is high severity. Times are shown in IST.
        </p>
      </div>

      <div className={`${cardClass} mb-4 sm:mb-6`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} aria-label="To date" />
          <select value={uidFilter} onChange={(e) => setUidFilter(e.target.value)} className={inputClass} aria-label="Account">
            <option value="all">All accounts</option>
            {accounts.map((a) => (
              <option key={a.uid} value={a.uid}>
                {a.name ? `${a.name} — ${a.email}` : a.email}
                {a.flagged ? ' ⚠' : ''}
              </option>
            ))}
          </select>
          <button
            onClick={() => { const [f, t] = last30(); setEmail(''); setUidFilter('all'); setFlaggedOnly(false); setFrom(f); setTo(t); load(f, t); }}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            Last 30 days
          </button>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="search"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Filter by email or name..."
              className={`w-full pl-10 ${inputClass}`}
            />
          </div>
          <label className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200">
            <input type="checkbox" checked={flaggedOnly} onChange={(e) => setFlaggedOnly(e.target.checked)} />
            Flagged only
          </label>
          <button onClick={() => load()} className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition">
            Apply
          </button>
        </div>
      </div>

      {truncated && (
        <p className="mb-4 text-sm text-orange-700 dark:text-orange-300">
          More than 2000 events in this range — only the newest 2000 are shown. Narrow the date range for complete logs.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 sm:gap-4 mb-4 sm:mb-6">
        <div className={cardClass}>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{visible.length}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">Clock events</div>
        </div>
        <div className={cardClass}>
          <div className="text-2xl font-bold text-orange-600 dark:text-orange-400">{flaggedCount}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">Flagged (≥2 min difference)</div>
        </div>
        <div className={cardClass}>
          <div className="text-2xl font-bold text-red-600 dark:text-red-400">{highCount}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">High (≥10 min difference)</div>
        </div>
        <div className={cardClass}>
          <div className="text-2xl font-bold text-gray-900 dark:text-white">{flaggedAccounts}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">
            Accounts flagged{maxDrift != null && <span className="block text-xs mt-1">Largest: {formatDrift(maxDrift)}</span>}
          </div>
        </div>
      </div>

      {loading ? (
        <div className={`${cardClass} p-12 text-center`}>
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-400">Loading time drift logs...</p>
        </div>
      ) : (
        <div className={`${cardClass} p-0 overflow-x-auto`}>
          <table className="w-full text-sm text-left text-gray-700 dark:text-gray-200">
            <thead className="text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="px-4 py-3">Actual time (server, IST)</th>
                <th className="px-4 py-3">Device time (IST)</th>
                <th className="px-4 py-3">Difference</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((l) => (
                <tr
                  key={l.id}
                  className={`border-b border-gray-200 dark:border-gray-700 ${
                    l.severity === 'high'
                      ? 'bg-red-50 dark:bg-red-900/20'
                      : l.severity === 'warning'
                        ? 'bg-orange-50 dark:bg-orange-900/20'
                        : ''
                  }`}
                >
                  <td className="px-4 py-3 whitespace-nowrap">{fmt(l.serverTime)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{fmt(l.clientTime)}</td>
                  <td className={`px-4 py-3 whitespace-nowrap ${l.flagged ? 'font-medium' : ''}`}>
                    {formatDrift(l.driftSeconds)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${SEVERITY_CLASS[l.severity]}`}>
                      {SEVERITY_LABEL[l.severity]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {l.name && <div className="font-medium">{l.name}</div>}
                    <div className={l.name ? 'text-xs text-gray-500 dark:text-gray-400' : ''}>{l.email || '—'}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{l.action === 'clock_in' ? 'Clock in' : 'Clock out'}</td>
                  <td className="px-4 py-3" title={l.userAgent || undefined}>
                    {deviceLabel(l.userAgent)}
                    {l.deviceId && <span className="text-gray-400 dark:text-gray-500"> · #{l.deviceId.slice(0, 8)}</span>}
                  </td>
                  <td className="px-4 py-3">{l.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && (
            <p className="p-8 text-center text-gray-500 dark:text-gray-400">No clock events in this range yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
