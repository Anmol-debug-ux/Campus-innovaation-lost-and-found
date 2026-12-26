import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { grantAdminSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import { requireRole } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import type { AdminPermission } from '@/types';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireRole(['super_admin'], request);
    const snap = await getAdminDb()
      .collection('users')
      .where('role', 'in', ['admin', 'super_admin'])
      .get();

    const admins = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        uid: d.id,
        displayName: data.displayName,
        email: data.email,
        role: data.role,
        accountStatus: data.accountStatus,
        adminMeta: data.adminMeta ?? null,
      };
    });

    return okResponse(admins, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireRole(['super_admin'], request);
    const parsed = grantAdminSchema.parse(await request.json());

    const auth = getAdminAuth();
    const userRecord = await auth.getUser(parsed.uid);
    if (userRecord.customClaims?.role === 'super_admin') {
      throw new AppError('CONFLICT', 'Target user is already a Super Admin.');
    }

    const permissions = parsed.permissions as AdminPermission[];
    await setVerifiedCustomClaims(
      parsed.uid,
      {
        role: 'admin',
        verified: true,
        phoneVerified: Boolean(userRecord.customClaims?.phoneVerified),
        permissions,
      },
      { revokeSessions: true }
    );

    const now = new Date().toISOString();
    await getAdminDb().collection('users').doc(parsed.uid).update({
      role: 'admin',
      adminMeta: {
        permissions,
        assignedBy: session.uid,
        assignedAt: now,
      },
      updatedAt: now,
    });

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'admin.granted',
      severity: 'critical',
      targetType: 'user',
      targetId: parsed.uid,
      ip: getClientIp(request),
      diffSummary: { permissions },
      requestId,
    });

    return okResponse({ uid: parsed.uid, role: 'admin', permissions }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
