import { NextRequest, NextResponse } from 'next/server';
import { UserRole, CustomClaims } from '@/types/auth.types';
import admin from '@/lib/firebase-admin';
import { adminDb } from '@/lib/firebase-admin';

/**
 * Server-side authentication utilities for API routes
 * Uses Firebase Admin SDK for secure token verification
 */

// In-memory cache for user profiles to avoid Firestore reads on every API call
// key: uid, value: { data, timestamp }
const USER_PROFILE_CACHE = new Map<string, { data: any; timestamp: number }>();
const PROFILE_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCachedProfile(uid: string): any | null {
  const cached = USER_PROFILE_CACHE.get(uid);
  if (cached && Date.now() - cached.timestamp < PROFILE_CACHE_TTL) {
    return cached.data;
  }
  if (cached) USER_PROFILE_CACHE.delete(uid);
  return null;
}

function setCachedProfile(uid: string, data: any): void {
  USER_PROFILE_CACHE.set(uid, { data, timestamp: Date.now() });
}

export function invalidateProfileCache(uid: string): void {
  USER_PROFILE_CACHE.delete(uid);
}

// Per-device memory of who was seen on this server instance: key = uid|deviceId|userAgent.
// The device ID stops two phones with the same browser user agent sharing login state.
const seenDevices = new Map<string, { ts: number; ip: string | null; authTime: number }>();
const ACTIVITY_TTL = 10 * 60 * 1000;
// How close a request's token auth_time must be to count as the sign-in itself.
const SIGN_IN_WINDOW_S = 10 * 60;
// Login rows can be repeated by concurrent requests or another server instance.
// Remember their stable token timestamp so one sign-in is not counted twice.
const loggedSessions = new Map<string, number>();
const SESSION_CACHE_TTL = 24 * 60 * 60 * 1000;

/** IP, user agent, and the device id / model the client sends (UA Client Hints). */
export function requestMeta(request: NextRequest) {
  const deviceId = request.headers.get('x-device-id');
  const deviceModel = request.headers.get('x-device-model');
  return {
    ip: request.headers.get('x-forwarded-for')?.split(',')[0].trim().slice(0, 64) || null,
    userAgent: request.headers.get('user-agent')?.slice(0, 300) || null,
    deviceId: deviceId && /^[A-Za-z0-9_-]{8,64}$/.test(deviceId) ? deviceId : null,
    deviceModel: deviceModel?.replace(/[^\w .+-]/g, '').trim().slice(0, 64) || null,
  };
}

/**
 * Audit trail of which account was used from which device / IP.
 * Runs on every verified request; a row is written only on a new login session,
 * a sign-in session, an IP change, or once per ACTIVITY_TTL per device.
 * Clock in/out rows are not written here: this runs before the attendance route
 * decides, so a rejected clock-out would be recorded as one. See logClockEvent.
 * ponytail: dedupe state is per-instance, so another server instance can still log
 * a duplicate session — use Firestore/Redis if exact cross-instance counts are needed.
 */
export async function logActivity(
  request: NextRequest,
  uid: string,
  email: string | null,
  role: UserRole,
  authTime: number
) {
  try {
    const meta = requestMeta(request);
    // Legacy clients send no device ID; keep their original device identity.
    const key = `${uid}|${meta.deviceId || meta.userAgent}`;
    const prev = seenDevices.get(key);
    const now = Date.now();
    const sessionKey = `${uid}|${authTime}`;
    for (const [k, ts] of loggedSessions) if (now - ts > SESSION_CACHE_TTL) loggedSessions.delete(k);

    let type: 'login' | 'ip_change' | 'activity' | null = null;
    // A sign-in is a fresh token, not "the first request this server instance has seen":
    // the latter turns every serverless instance's first request into a fake login row.
    const freshSignIn = authTime > 0 && now / 1000 - authTime < SIGN_IN_WINDOW_S;
    if (freshSignIn && !loggedSessions.has(sessionKey)) {
      type = 'login';
      loggedSessions.set(sessionKey, now);
    } else if (prev && prev.ip !== meta.ip) type = 'ip_change';
    else if (prev && now - prev.ts > ACTIVITY_TTL) type = 'activity';
    if (!type) {
      // Remember a device seen for the first time without writing a row for it.
      if (!prev) seenDevices.set(key, { ts: now, ip: meta.ip, authTime });
      return;
    }

    seenDevices.set(key, { ts: now, ip: meta.ip, authTime });
    if (seenDevices.size > 10000) {
      for (const [k, v] of seenDevices) if (now - v.ts > ACTIVITY_TTL) seenDevices.delete(k);
    }
    const { adminDb } = await import('@/lib/firebase-admin');
    await adminDb.collection('login_activity').add({
      uid,
      email,
      role,
      type,
      ip: meta.ip,
      userAgent: meta.userAgent,
      deviceId: meta.deviceId,
      deviceModel: meta.deviceModel,
      path: request.nextUrl.pathname,
      authTime,
      timestamp: new Date(),
    });
  } catch (error) {
    // Auditing must never break the request it audits
    console.error('login activity log failed:', error);
  }
}

/**
 * Audit a clock in/out that the attendance route actually committed. Called by the route
 * after the write succeeds, so rejected attempts (device binding, missing form) never
 * appear as clock events. `recordId` links the row to the attendance record.
 */
export async function logClockEvent(
  request: NextRequest,
  uid: string,
  email: string | null,
  role: UserRole,
  type: 'clock_in' | 'clock_out',
  recordId: string
) {
  try {
    const { adminDb } = await import('@/lib/firebase-admin');
    await adminDb.collection('login_activity').add({
      uid,
      email,
      role,
      type,
      ...requestMeta(request),
      recordId,
      timestamp: new Date(),
    });
  } catch (error) {
    console.error('clock activity log failed:', error);
  }
}

export interface AuthenticatedRequest extends NextRequest {
  user?: {
    uid: string;
    email: string | null;
    claims: CustomClaims;
  };
}

/**
 * Extract and verify Firebase ID token from request headers using Firebase Admin SDK
 */
export async function verifyAuthToken(request: NextRequest): Promise<{
  success: boolean;
  user?: {
    uid: string;
    email: string | null;
    claims: CustomClaims;
  };
  error?: string;
}> {
  try {
    const authHeader = request.headers.get('authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return {
        success: false,
        error: 'Missing or invalid authorization header',
      };
    }

    const idToken = authHeader.split('Bearer ')[1];

    if (!idToken) {
      return {
        success: false,
        error: 'Missing ID token',
      };
    }

    // Verify the ID token using Firebase Admin SDK
    // Pass false for checkRevoked to speed up verification (skip extra network call)
    const decodedToken = await admin.auth().verifyIdToken(idToken, false);

    if (!decodedToken || !decodedToken.uid) {
      return {
        success: false,
        error: 'Invalid token',
      };
    }

    // Try to get user profile from cache first (avoids Firestore read on every API call)
    let userData = getCachedProfile(decodedToken.uid);

    if (!userData) {
      // Cache miss — fetch from Firestore and cache for 5 minutes
      const userDoc = await adminDb.collection('users').doc(decodedToken.uid).get();

      if (!userDoc.exists) {
        return {
          success: false,
          error: 'User profile not found',
        };
      }

      userData = userDoc.data();
      setCachedProfile(decodedToken.uid, userData);
    }

    const role = (decodedToken.role as UserRole) || userData?.role || 'employee';

    await logActivity(request, decodedToken.uid, decodedToken.email || null, role, decodedToken.auth_time || 0);

    // Build custom claims
    const claims: CustomClaims = {
      role,
      permissions: userData?.permissions || [],
      isAdmin: role === 'admin',
      createdAt: userData?.createdAt || new Date().toISOString(),
      lastRoleUpdate: userData?.lastRoleUpdate || new Date().toISOString(),
    };

    return {
      success: true,
      user: {
        uid: decodedToken.uid,
        email: decodedToken.email || null,
        claims,
      },
    };
  } catch (error: any) {
    console.error('Token verification error:', error);

    // Provide specific error messages for common issues
    if (error.code === 'auth/id-token-expired') {
      return {
        success: false,
        error: 'Token expired. Please sign in again.',
      };
    }

    if (error.code === 'auth/id-token-revoked') {
      return {
        success: false,
        error: 'Token revoked. Please sign in again.',
      };
    }

    if (error.code === 'auth/argument-error') {
      return {
        success: false,
        error: 'Invalid token format',
      };
    }

    return {
      success: false,
      error: 'Token verification failed',
    };
  }
}

/**
 * Middleware to protect API routes with authentication
 */
export function withAuth<T = any>(
  handler: (request: AuthenticatedRequest, context?: T) => Promise<NextResponse>
) {
  return async (request: NextRequest, context?: T): Promise<NextResponse> => {
    const authResult = await verifyAuthToken(request);

    if (!authResult.success) {
      return NextResponse.json(
        { error: authResult.error || 'Authentication failed' },
        { status: 401 }
      );
    }

    // Add user info to request
    const authenticatedRequest = request as AuthenticatedRequest;
    authenticatedRequest.user = authResult.user;

    return handler(authenticatedRequest, context);
  };
}

/**
 * Middleware to protect API routes with role-based access control
 */
export function withRoleAuth<T = any>(
  allowedRoles: UserRole[],
  handler: (request: AuthenticatedRequest, context?: T) => Promise<NextResponse>
) {
  return withAuth(async (request: AuthenticatedRequest, context?: T): Promise<NextResponse> => {
    const userRole = request.user?.claims.role;

    if (!userRole || !allowedRoles.includes(userRole)) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      );
    }

    return handler(request, context);
  });
}

/**
 * Middleware to protect API routes with permission-based access control
 */
export function withPermissionAuth<T = any>(
  requiredPermissions: string[],
  handler: (request: AuthenticatedRequest, context?: T) => Promise<NextResponse>
) {
  return withAuth(async (request: AuthenticatedRequest, context?: T): Promise<NextResponse> => {
    const userPermissions = request.user?.claims.permissions || [];

    const hasAllPermissions = requiredPermissions.every(permission =>
      userPermissions.includes(permission)
    );

    if (!hasAllPermissions) {
      return NextResponse.json(
        { error: 'Insufficient permissions' },
        { status: 403 }
      );
    }

    return handler(request, context);
  });
}

/**
 * Admin-only API route protection
 */
export function withAdminAuth<T = any>(
  handler: (request: AuthenticatedRequest, context?: T) => Promise<NextResponse>
) {
  return withRoleAuth(['admin'], handler);
}

/**
 * Manager+ API route protection (admin and manager roles)
 */
export function withManagerAuth<T = any>(
  handler: (request: AuthenticatedRequest, context?: T) => Promise<NextResponse>
) {
  return withRoleAuth(['admin', 'manager'], handler);
}

/**
 * Extract user ID from authenticated request
 */
export function getUserId(request: AuthenticatedRequest): string | null {
  return request.user?.uid || null;
}

/**
 * Extract user role from authenticated request
 */
export function getUserRole(request: AuthenticatedRequest): UserRole | null {
  return request.user?.claims.role || null;
}

/**
 * Check if user has specific permission
 */
export function hasPermission(
  request: AuthenticatedRequest,
  permission: string
): boolean {
  const userPermissions = request.user?.claims.permissions || [];
  return userPermissions.includes(permission);
}

/**
 * Check if user has specific role
 */
export function hasRole(
  request: AuthenticatedRequest,
  role: UserRole | UserRole[]
): boolean {
  const userRole = request.user?.claims.role;
  if (!userRole) return false;

  if (Array.isArray(role)) {
    return role.includes(userRole);
  }

  return userRole === role;
}

/**
 * Create error response for authentication failures
 */
export function createAuthErrorResponse(
  message: string,
  status: number = 401
): NextResponse {
  return NextResponse.json(
    { error: message },
    { status }
  );
}

/**
 * Create error response for authorization failures
 */
export function createAuthzErrorResponse(
  message: string = 'Insufficient permissions'
): NextResponse {
  return NextResponse.json(
    { error: message },
    { status: 403 }
  );
}