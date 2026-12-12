import { NextRequest, NextResponse } from 'next/server';
import { attendanceAdminService } from '@/services/attendance-admin.service';
import { clockInDataSchema } from '@/lib/attendance-validation';
import { ErrorResponses } from '@/lib/api-error-handler';
import { createDeviceToken, DEVICE_COOKIE, isDeviceId } from '@/lib/device-binding';
import { logTimeDrift } from '@/lib/time-drift-log';

export async function POST(request: NextRequest) {
  try {
    const { verifyAuthToken, logClockEvent } = await import('@/lib/server-auth');
    const authResult = await verifyAuthToken(request);

    if (!authResult.success || !authResult.user) {
      return ErrorResponses.unauthorized();
    }

    const userRole = authResult.user.claims.role;
    if (!['admin', 'manager', 'employee'].includes(userRole)) {
      return ErrorResponses.forbidden('Insufficient permissions');
    }

    const body = await request.json();

    if (!isDeviceId(body.deviceId)) {
      return ErrorResponses.badRequest('A valid deviceId is required');
    }
    if (body.employeeId && body.employeeId !== authResult.user.uid) {
      return ErrorResponses.forbidden('You can only clock in yourself');
    }

    // Observation only: record what the device clock reported against real server time.
    await logTimeDrift({
      request,
      uid: authResult.user.uid,
      email: authResult.user.email,
      role: userRole,
      action: 'clock_in',
      clientTimestamp: body.timestamp,
    });

    const validatedData = clockInDataSchema.parse({
      employeeId: authResult.user.uid,
      timestamp: new Date(body.timestamp || Date.now()),
      location: body.location,
      notes: body.notes,
    });

    const record = await attendanceAdminService.clockIn({
      ...validatedData,
      employeeName: body.employeeName || authResult.user.email || '',
      deviceId: body.deviceId,
    });

    if (!record) {
      return NextResponse.json(
        { error: 'Already clocked in', message: 'Employee has already clocked in today' },
        { status: 409 }
      );
    }

    // Audit only the committed clock-in, so a failed attempt is never shown as attendance.
    await logClockEvent(request, authResult.user.uid, authResult.user.email, userRole, 'clock_in', record.id);

    const response = NextResponse.json(record, { status: 201 });
    // This device is now the only one allowed to clock the account out today.
    const secure = request.headers.get('x-forwarded-proto') === 'https' || request.nextUrl.protocol === 'https:';
    response.cookies.set(DEVICE_COOKIE, createDeviceToken(authResult.user.uid, body.deviceId), {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 2 * 86400,
    });
    return response;
  } catch (error: any) {
    console.error('Clock in error:', error);

    if (error.name === 'ZodError') {
      return NextResponse.json(
        { error: 'Validation Error', message: 'Invalid input data', details: error.errors },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: 'Internal Server Error', message: error.message || 'Failed to clock in' },
      { status: 500 }
    );
  }
}
