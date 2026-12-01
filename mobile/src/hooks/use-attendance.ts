import * as Location from 'expo-location';
import { useCallback, useState } from 'react';

import { useSession } from '@/contexts/auth';
import { ApiError, api } from '@/lib/api';
import { drainAttendanceQueue, enqueueAttendance } from '@/lib/attendance-queue';
import type { AttendanceRecord, AttendanceStatus } from '@/lib/types';

export type CapturedLocation = {
  latitude: number;
  longitude: number;
  accuracy?: number;
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Location request timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Captures the device location for attendance. Throws with a user-facing
 * message instead of silently returning undefined — the API treats location
 * as optional, so swallowing errors here stored records with no coordinates.
 */
async function currentLocation(): Promise<CapturedLocation> {
  const enabled = await Location.hasServicesEnabledAsync().catch(() => true);
  if (!enabled) {
    throw new Error('Location (GPS) is turned off. Enable location services and try again.');
  }

  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error(
      'Location permission is required for attendance. Allow location access in Settings and try again.'
    );
  }

  const toCoords = (position: Location.LocationObject): CapturedLocation => ({
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy:
      typeof position.coords.accuracy === 'number' && Number.isFinite(position.coords.accuracy)
        ? position.coords.accuracy
        : undefined,
  });

  try {
    const position = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        mayShowUserSettingsDialog: true,
      }),
      15_000
    );
    return toCoords(position);
  } catch (highError) {
    // Fall back to a faster fix, then to the last cached position.
    try {
      const position = await withTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: true,
        }),
        10_000
      );
      return toCoords(position);
    } catch (balancedError) {
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) return toCoords(last);
      console.warn('[attendance] location capture failed', { highError, balancedError });
      throw new Error(
        'Could not get your location. Turn on GPS, move to an open area and try again.'
      );
    }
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

    let location: CapturedLocation;
    try {
      location = await currentLocation();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get your location');
      setBusy(null);
      return;
    }

    const payload = {
      employeeId: userId,
      employeeName: session?.profile?.displayName || session?.user.email || '',
      timestamp: new Date().toISOString(),
      location,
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

    let location: CapturedLocation;
    try {
      location = await currentLocation();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get your location');
      setBusy(null);
      return;
    }

    const payload = {
      recordId: status.currentRecordId,
      timestamp: new Date().toISOString(),
      location,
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
