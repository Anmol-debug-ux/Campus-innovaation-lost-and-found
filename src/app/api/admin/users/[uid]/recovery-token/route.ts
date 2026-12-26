import { getAdminDb } from '@/lib/firebase/admin';
import { writeAuditLog } from '@/server/audit/logger';
import { createRecoveryToken } from '@/server/auth/otp';
import { requireAdminPermission } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';

/**
 * Issues a single-use, 15-minute password recovery token so an Admin/Super Admin
 * can assist a verified student/member who lost access to their password.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('users:manage_students', request);
    const { uid } = await context.params;

    const db = getAdminDb();
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists) {
      throw new AppError('NOT_FOUND', 'User account not found.');
    }

    const targetRole = String(userSnap.data()?.role ?? 'visitor');
    if (targetRole === 'super_admin' && session.role !== 'super_admin') {
      throw new AppError('FORBIDDEN', 'Only a Super Admin can reset a Super Admin account.');
    }
    if (targetRole === 'admin' && session.role !== 'super_admin') {
      throw new AppError('FORBIDDEN', 'Only a Super Admin can reset an Admin account.');
    }

    const rawToken = await createRecoveryToken(uid);

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'auth.recovery_requested',
      severity: 'warning',
      targetType: 'user',
      targetId: uid,
      ip: getClientIp(request),
      diffSummary: { mode: 'admin_issued_recovery_token', targetRole },
      requestId,
    });

    return okResponse(
      {
        uid,
        recoveryToken: rawToken,
        expiresInMinutes: 15,
        message: 'Single-use recovery token issued (valid for 15 minutes — shown once).',
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
