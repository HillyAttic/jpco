import * as Location from 'expo-location';
import { useCallback, useState } from 'react';

import { useSession } from '@/contexts/auth';
import { ApiError, api } from '@/lib/api';
import { drainAttendanceQueue, enqueueAttendance } from '@/lib/attendance-queue';
import type { AttendanceRecord, AttendanceStatus } from '@/lib/types';

async function currentLocation(): Promise<{ latitude: number; longitude: number } | undefined> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return undefined;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch {
    // Location is optional on the API. Don't block attendance on it.
    return undefined;
  }
}

export function useAttendance() {
  const { session } = useSession();
  const userId = session?.user.uid;
  const [status, setStatus] = useState<AttendanceStatus | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setError(null);
      // Flush anything the user did while offline before reading status.
      await drainAttendanceQueue().catch(() => {});

      const start = new Date();
      start.setDate(start.getDate() - 14);
      const s = await api.get<AttendanceStatus>(`/api/attendance/status?employeeId=${userId}`);
      // Managers can be denied their own history by the records route; status is the critical call.
      const r = await api
        .get<AttendanceRecord[]>(
          `/api/attendance/records?employeeId=${userId}&startDate=${start.toISOString()}`
        )
        .catch(() => [] as AttendanceRecord[]);
      setStatus(s);
      setRecords(Array.isArray(r) ? r : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const clockIn = async () => {
    if (!userId) return;
    setBusy('in');
    setError(null);
    setNotice(null);
    const payload = {
      employeeId: userId,
      employeeName: session?.profile?.displayName || session?.user.email || '',
      timestamp: new Date().toISOString(),
      location: await currentLocation(),
    };
    try {
      await api.post('/api/attendance/clock-in', payload);
      await refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
      } else {
        await enqueueAttendance({ kind: 'clock-in', ...payload });
        setNotice('Saved offline — it will sync when you are back online.');
      }
    } finally {
      setBusy(null);
    }
  };

  const clockOut = async () => {
    if (!status?.currentRecordId) {
      setError('No active attendance record');
      return;
    }
    setBusy('out');
    setError(null);
    setNotice(null);
    const payload = {
      recordId: status.currentRecordId,
      timestamp: new Date().toISOString(),
      location: await currentLocation(),
    };
    try {
      await api.post('/api/attendance/clock-out', payload);
      await refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
      } else {
        await enqueueAttendance({ kind: 'clock-out', ...payload });
        setNotice('Clock-out saved offline — it will sync when you are back online.');
      }
    } finally {
      setBusy(null);
    }
  };

  const toggleBreak = async () => {
    if (!status?.currentRecordId) {
      setError('No active attendance record');
      return;
    }
    setBusy('break');
    setError(null);
    setNotice(null);
    try {
      await api.post(
        status.isOnBreak ? '/api/attendance/break/end' : '/api/attendance/break/start',
        { recordId: status.currentRecordId }
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  return {
    status,
    records,
    loading,
    busy,
    error,
    notice,
    refresh,
    clockIn,
    clockOut,
    toggleBreak,
  };
}
