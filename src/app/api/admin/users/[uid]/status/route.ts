import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { adminUserStatusSchema } from '@/lib/validation/schemas';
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('users:disable', request);
    const { uid } = await context.params;
    const parsed = adminUserStatusSchema.parse(await request.json());

    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'User not found.');
    }

    const targetRole = snap.data()?.role as string | undefined;
    if (targetRole === 'super_admin') {
      throw new AppError('FORBIDDEN', 'Super Admin accounts cannot be disabled by an Admin.');
    }
    if (targetRole === 'admin' && session.role !== 'super_admin') {
      throw new AppError('FORBIDDEN', 'Only a Super Admin can disable an Admin account.');
    }

    const disabled = parsed.status === 'disabled';
    const auth = getAdminAuth();
    await auth.updateUser(uid, { disabled });
    if (disabled) {
      await auth.revokeRefreshTokens(uid);
    }
    invalidateSessionCache(uid);

    const now = new Date().toISOString();
    await userRef.update({ accountStatus: parsed.status, updatedAt: now });

    const rollHmac = snap.data()?.studentMeta?.rollHmac as string | undefined;
    if (rollHmac) {
      await db.collection('rollNumberDirectory').doc(rollHmac).update({
        status: parsed.status,
        updatedAt: now,
      });
    }

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'user.status_changed',
      severity: 'warning',
      targetType: 'user',
      targetId: uid,
      ip: getClientIp(request),
      diffSummary: { status: parsed.status, reason: parsed.reason ?? null },
      requestId,
    });

    return okResponse({ uid, accountStatus: parsed.status }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
