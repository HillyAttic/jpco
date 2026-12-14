import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, ErrorResponses } from '@/lib/api-error-handler';
import { Timestamp } from 'firebase-admin/firestore';

/**
 * POST /api/nrt-invoices/[id]/tray
 * Admin-only: turn an NRT invoice into a Pending Invoice (the existing tray)
 * and remove it from the NRT list.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { verifyAuthToken } = await import('@/lib/server-auth');
    const authResult = await verifyAuthToken(request);

    if (!authResult.success || !authResult.user) {
      return ErrorResponses.unauthorized();
    }
    if (authResult.user.claims.role !== 'admin') {
      return ErrorResponses.forbidden('Only admins can move NRT invoices to the tray');
    }

    const { id } = await params;
    const { adminDb } = await import('@/lib/firebase-admin');
    const nrtRef = adminDb.collection('nrt_invoices').doc(id);
    const nrtDoc = await nrtRef.get();

    if (!nrtDoc.exists) {
      return ErrorResponses.notFound('NRT invoice');
    }

    const nrt = nrtDoc.data()!;
    const now = Timestamp.now();

    const pendingRef = await adminDb.collection('pending_invoices').add({
      clientName: nrt.client || null,
      services: nrt.natureOfWork || null,
      amount: nrt.amount ?? null,
      description: null,
      remark: nrt.remark ?? null,
      status: 'pending',
      archivedAt: null,
      source: 'nrt',
      nrtInvoiceId: id,
      submittedBy: nrt.submittedBy ?? null,
      submittedByName: nrt.submittedByName ?? null,
      createdAt: now,
      updatedAt: now,
    });

    await nrtRef.delete();

    return NextResponse.json({ success: true, pendingInvoiceId: pendingRef.id });
  } catch (error) {
    return handleApiError(error);
  }
}
