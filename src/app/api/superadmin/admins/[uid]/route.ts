import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { updateAdminPermissionsSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import { invalidateSessionCache, requireRole } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import type { AdminPermission } from '@/types';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireRole(['super_admin'], request);
    const { uid } = await context.params;
    const parsed = updateAdminPermissionsSchema.parse(await request.json());

    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    if (!snap.exists || snap.data()?.role !== 'admin') {
      throw new AppError('NOT_FOUND', 'Admin account not found.');
    }

    const permissions = parsed.permissions as AdminPermission[];
    const userRecord = await getAdminAuth().getUser(uid);
    await setVerifiedCustomClaims(
      uid,
      {
        role: 'admin',
        verified: true,
        phoneVerified: Boolean(userRecord.customClaims?.phoneVerified),
        permissions,
      },
      { revokeSessions: true }
    );

    const now = new Date().toISOString();
    await userRef.update({
      'adminMeta.permissions': permissions,
      updatedAt: now,
    });
    invalidateSessionCache(uid);

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'admin.permissions_updated',
      severity: 'critical',
      targetType: 'user',
      targetId: uid,
      ip: getClientIp(request),
      diffSummary: { permissions },
      requestId,
    });

    return okResponse({ uid, permissions }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireRole(['super_admin'], request);
    const { uid } = await context.params;

    if (uid === session.uid) {
      throw new AppError('FORBIDDEN', 'You cannot revoke your own Super Admin privileges.');
    }

    const db = getAdminDb();
    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'User not found.');
    }
    if (snap.data()?.role === 'super_admin') {
      throw new AppError('FORBIDDEN', 'Cannot revoke another Super Admin via this endpoint.');
    }

    const userRecord = await getAdminAuth().getUser(uid);
    await setVerifiedCustomClaims(
      uid,
      {
        role: 'visitor',
        verified: Boolean(userRecord.emailVerified),
        phoneVerified: Boolean(userRecord.customClaims?.phoneVerified),
      },
      { revokeSessions: true }
    );

    await userRef.update({
      role: 'visitor',
      adminMeta: null,
      updatedAt: new Date().toISOString(),
    });
    invalidateSessionCache(uid);

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'admin.revoked',
      severity: 'critical',
      targetType: 'user',
      targetId: uid,
      ip: getClientIp(request),
      diffSummary: { downgradedTo: 'visitor' },
      requestId,
    });

    return okResponse({ uid, revoked: true }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
