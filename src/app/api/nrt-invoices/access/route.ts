import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, ErrorResponses } from '@/lib/api-error-handler';
import { NRT_ACCESS_COLLECTION, NRT_ACCESS_DOC, getNrtAllowedUserIds } from '@/lib/nrt-access';
import { Timestamp } from 'firebase-admin/firestore';

/** GET: current user's access flag + the admin-managed allow-list. */
export async function GET(request: NextRequest) {
  try {
    const { verifyAuthToken } = await import('@/lib/server-auth');
    const authResult = await verifyAuthToken(request);

    if (!authResult.success || !authResult.user) {
      return ErrorResponses.unauthorized();
    }

    const { uid, claims } = authResult.user;
    const isAdmin = claims.role === 'admin';
    const allowedUserIds = await getNrtAllowedUserIds();

    return NextResponse.json({
      hasAccess: isAdmin || allowedUserIds.includes(uid),
      // Only admins manage the allow-list.
      allowedUserIds: isAdmin ? allowedUserIds : [],
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PUT: replace the allow-list (admin only). */
export async function PUT(request: NextRequest) {
  try {
    const { verifyAuthToken } = await import('@/lib/server-auth');
    const authResult = await verifyAuthToken(request);

    if (!authResult.success || !authResult.user) {
      return ErrorResponses.unauthorized();
    }
    if (authResult.user.claims.role !== 'admin') {
      return ErrorResponses.forbidden('Only admins can assign NRT invoice access');
    }

    const body = await request.json();
    if (!Array.isArray(body.allowedUserIds)) {
      return ErrorResponses.badRequest('allowedUserIds must be an array');
    }

    const allowedUserIds = body.allowedUserIds
      .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      .slice(0, 500);

    const { adminDb } = await import('@/lib/firebase-admin');
    await adminDb
      .collection(NRT_ACCESS_COLLECTION)
      .doc(NRT_ACCESS_DOC)
      .set(
        {
          allowedUserIds,
          updatedAt: Timestamp.now(),
          updatedBy: authResult.user.uid,
        },
        { merge: true }
      );

    return NextResponse.json({ success: true, allowedUserIds });
  } catch (error) {
    return handleApiError(error);
  }
}
