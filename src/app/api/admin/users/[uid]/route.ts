import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { writeAuditLog } from '@/server/audit/logger';
import { invalidateSessionCache, requireAdminPermission } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('users:delete', request);
    const { uid } = await context.params;

    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'User not found.');
    }

    const targetRole = snap.data()?.role as string | undefined;
    if (targetRole === 'super_admin' || targetRole === 'admin') {
      throw new AppError(
        'FORBIDDEN',
        'Privileged accounts must be revoked by a Super Admin before deletion.'
      );
    }

    const auth = getAdminAuth();
    await auth.updateUser(uid, { disabled: true });
    await auth.revokeRefreshTokens(uid);
    invalidateSessionCache(uid);

    const now = new Date().toISOString();
    await userRef.update({ accountStatus: 'deleted', updatedAt: now });

    const rollHmac = snap.data()?.studentMeta?.rollHmac as string | undefined;
    if (rollHmac) {
      await db.collection('rollNumberDirectory').doc(rollHmac).update({
        status: 'deleted',
        updatedAt: now,
      });
    }

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'user.deleted',
      severity: 'critical',
      targetType: 'user',
      targetId: uid,
      ip: getClientIp(request),
      diffSummary: { softDeleted: true, targetRole },
      requestId,
    });

    return okResponse({ uid, deleted: true }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
