import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError, api } from './api';

type Location = { latitude: number; longitude: number; accuracy?: number } | undefined;

export type QueuedAttendance =
  | {
      kind: 'clock-in';
      employeeId: string;
      employeeName: string;
      timestamp: string;
      location?: Location;
    }
  | {
      kind: 'clock-out';
      recordId: string;
      timestamp: string;
      location?: Location;
    };

const KEY = 'attendance.queue.v1';

async function read(): Promise<QueuedAttendance[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function write(queue: QueuedAttendance[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(queue));
}

export async function enqueueAttendance(entry: QueuedAttendance) {
  const queue = await read();
  queue.push(entry);
  await write(queue);
}

/** Replay queued clock-ins/outs. Rejected (4xx) entries are dropped; network/5xx keep the rest. */
export async function drainAttendanceQueue(): Promise<{
  synced: number;
  remaining: number;
}> {
  const queue = await read();
  let i = 0;

  for (; i < queue.length; i++) {
    const entry = queue[i];
    try {
      if (entry.kind === 'clock-in') {
        await api.post('/api/attendance/clock-in', {
          employeeId: entry.employeeId,
          employeeName: entry.employeeName,
          timestamp: entry.timestamp,
          location: entry.location,
        });
      } else {
        await api.post('/api/attendance/clock-out', {
          recordId: entry.recordId,
          timestamp: entry.timestamp,
          location: entry.location,
        });
      }
    } catch (e) {
      // 401/403: session not ready — retry later. Other 4xx: server said no, retrying won't help.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403) {
        continue;
      }
      break;
    }
  }

  const remaining = queue.slice(i);
  await write(remaining);
  return { synced: queue.length - remaining.length, remaining: remaining.length };
}
