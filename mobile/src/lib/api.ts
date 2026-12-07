import { auth } from './firebase';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://jpcoca.in').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  payload: any;

  constructor(message: string, status: number, payload?: any) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new ApiError('Not signed in', 401);

  const method = (init.method ?? 'GET').toUpperCase();
  const token = await user.getIdToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    // The API returns either { message } or { error }, sometimes both.
    const message = data?.message || data?.error || `Request failed (${res.status})`;
    throw new ApiError(message, res.status, data);
  }
  if (method === 'GET') remember(path, data);
  else cache.clear(); // Any write can change what a GET would return.
  return data as T;
}

// Last GET response per path, so screens can paint instantly while revalidating.
const cache = new Map<string, { at: number; data: unknown }>();
const CACHE_TTL = 120_000;

function remember(path: string, data: unknown) {
  cache.set(path, { at: Date.now(), data });
}

/** Synchronous cached GET response (undefined if missing or older than 2 min). */
export function peekCache<T>(path: string): T | undefined {
  const hit = cache.get(path);
  if (!hit || Date.now() - hit.at > CACHE_TTL) return undefined;
  return hit.data as T;
}

/** Warm the cache in the background (e.g. right after sign-in). */
export function prefetch(paths: string[]) {
  for (const path of paths) {
    if (peekCache(path) !== undefined) continue;
    void request(path).catch(() => {});
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
