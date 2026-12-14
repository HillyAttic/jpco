import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, ErrorResponses } from '@/lib/api-error-handler';
import { canAccessNrt } from '@/lib/nrt-access';
import { Timestamp } from 'firebase-admin/firestore';

const COLLECTION = 'nrt_invoices';

function serialize(doc: FirebaseFirestore.DocumentSnapshot) {
  const data = doc.data() ?? {};
  return {
    id: doc.id,
    date: data.date ?? '',
    natureOfWork: data.natureOfWork ?? '',
    client: data.client ?? '',
    amount: data.amount ?? null,
    remark: data.remark ?? null,
    submittedBy: data.submittedBy ?? '',
    submittedByName: data.submittedByName ?? '',
    createdAt: data.createdAt?.toDate?.()?.toISOString() ?? null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString() ?? null,
  };
}

/** GET: admins see every NRT invoice; employees see only the ones they submitted. */
export async function GET(request: NextRequest) {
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

    const { adminDb } = await import('@/lib/firebase-admin');
    const base = adminDb.collection(COLLECTION);
    const snapshot =
      claims.role === 'admin'
        ? await base.get()
        : await base.where('submittedBy', '==', uid).get();

    // Sort in memory (avoids a composite index on submittedBy + date).
    const invoices = snapshot.docs
      .map(serialize)
      .sort(
        (a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.createdAt || '').localeCompare(a.createdAt || '')
      );

    return NextResponse.json(invoices);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const natureOfWork = typeof body.natureOfWork === 'string' ? body.natureOfWork.trim() : '';
    const client = typeof body.client === 'string' ? body.client.trim() : '';

    if (!natureOfWork || !client) {
      return ErrorResponses.badRequest('Nature of work and client are required');
    }

    const date =
      typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : new Date().toISOString().slice(0, 10);

    const amount =
      body.amount === null || body.amount === undefined || body.amount === ''
        ? null
        : Number(body.amount);
    if (amount !== null && !Number.isFinite(amount)) {
      return ErrorResponses.badRequest('Amount must be a number');
    }

    const { adminDb } = await import('@/lib/firebase-admin');
    const userDoc = await adminDb.collection('users').doc(uid).get();
    const profile = userDoc.data() ?? {};
    const submittedByName =
      profile.displayName || profile.name || authResult.user.email || 'Unknown';

    const now = Timestamp.now();
    const invoiceData = {
      date,
      natureOfWork,
      client,
      amount,
      remark: typeof body.remark === 'string' && body.remark.trim() ? body.remark.trim() : null,
      submittedBy: uid,
      submittedByName,
      createdAt: now,
      updatedAt: now,
    };

    const docRef = await adminDb.collection(COLLECTION).add(invoiceData);

    return NextResponse.json(
      {
        id: docRef.id,
        ...invoiceData,
        createdAt: now.toDate().toISOString(),
        updatedAt: now.toDate().toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
