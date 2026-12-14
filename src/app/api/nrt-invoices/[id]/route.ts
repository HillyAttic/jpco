import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, ErrorResponses } from '@/lib/api-error-handler';
import { canAccessNrt } from '@/lib/nrt-access';
import { Timestamp } from 'firebase-admin/firestore';

const COLLECTION = 'nrt_invoices';

async function loadOwnedDoc(id: string, uid: string, role: string) {
  const { adminDb } = await import('@/lib/firebase-admin');
  const doc = await adminDb.collection(COLLECTION).doc(id).get();
  if (!doc.exists) return { error: ErrorResponses.notFound('NRT invoice') };

  const data = doc.data()!;
  const isOwner = data.submittedBy === uid;
  if (role !== 'admin' && !isOwner) {
    return { error: ErrorResponses.forbidden('You can only change your own NRT invoices') };
  }
  return { doc, data };
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { verifyAuthToken } = await import('@/lib/server-auth');
    const authResult = await verifyAuthToken(request);

    if (!authResult.success || !authResult.user) {
      return ErrorResponses.unauthorized();
    }

    const { uid, claims } = authResult.user;
    if (!(await canAccessNrt(uid, claims.role))) {
      return ErrorResponses.forbidden('You do not have NRT invoice access');
    }

    const { id } = await params;
    const loaded = await loadOwnedDoc(id, uid, claims.role);
    if (loaded.error) return loaded.error;

    const body = await request.json();
    const update: Record<string, unknown> = { updatedAt: Timestamp.now() };

    if (typeof body.natureOfWork === 'string' && body.natureOfWork.trim()) {
      update.natureOfWork = body.natureOfWork.trim();
    }
    if (typeof body.client === 'string' && body.client.trim()) {
      update.client = body.client.trim();
    }
    if (typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      update.date = body.date;
    }
    if ('amount' in body) {
      const raw = body.amount;
      const amount = raw === null || raw === undefined || raw === '' ? null : Number(raw);
      if (amount !== null && !Number.isFinite(amount)) {
        return ErrorResponses.badRequest('Amount must be a number');
      }
      update.amount = amount;
    }
    if ('remark' in body) {
      update.remark =
        typeof body.remark === 'string' && body.remark.trim() ? body.remark.trim() : null;
    }

    const { adminDb } = await import('@/lib/firebase-admin');
    await adminDb.collection(COLLECTION).doc(id).update(update);

    return NextResponse.json({ success: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { verifyAuthToken } = await import('@/lib/server-auth');
    const authResult = await verifyAuthToken(request);

    if (!authResult.success || !authResult.user) {
      return ErrorResponses.unauthorized();
    }

    const { uid, claims } = authResult.user;
    if (!(await canAccessNrt(uid, claims.role))) {
      return ErrorResponses.forbidden('You do not have NRT invoice access');
    }

    const { id } = await params;
    const loaded = await loadOwnedDoc(id, uid, claims.role);
    if (loaded.error) return loaded.error;

    const { adminDb } = await import('@/lib/firebase-admin');
    await adminDb.collection(COLLECTION).doc(id).delete();

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
