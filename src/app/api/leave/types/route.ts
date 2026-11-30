import { NextResponse } from 'next/server';
import { withAuth, AuthenticatedRequest } from '@/lib/server-auth';
import { adminDb } from '@/lib/firebase-admin';

/**
 * GET /api/leave/types
 * Active leave types for the mobile app's leave request form.
 */
export const GET = withAuth(async (_request: AuthenticatedRequest) => {
  const snapshot = await adminDb.collection('leave-types').get();
  const types = snapshot.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }) as any)
    .filter((type) => type.isActive !== false)
    .map((type) => ({ id: type.id, name: type.name, code: type.code, isPaid: type.isPaid }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

  return NextResponse.json(types, { status: 200 });
});
