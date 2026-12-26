import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { adminResolveAbuseSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAdminPermission } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('abuse:manage', request);
    const { id } = await context.params;
    const parsed = adminResolveAbuseSchema.parse(await request.json());

    const db = getAdminDb();
    const ref = db.collection('abuseReports').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'Abuse report not found.');
    }

    const now = new Date().toISOString();
    const batch = db.batch();
    batch.update(ref, {
      status: parsed.status,
      handledByUid: session.uid,
      resolutionNote: parsed.resolutionNote ?? null,
      resolvedAt: parsed.status === 'triaging' ? null : now,
    });

    if (parsed.addStrikeToUserUid) {
      batch.update(db.collection('users').doc(parsed.addStrikeToUserUid), {
        strikeCount: FieldValue.increment(1),
        updatedAt: now,
      });
    }

    await batch.commit();

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'abuse.resolved',
      severity: parsed.addStrikeToUserUid ? 'warning' : 'info',
      targetType: 'abuse_report',
      targetId: id,
      ip: getClientIp(request),
      diffSummary: {
        status: parsed.status,
        strikeAdded: Boolean(parsed.addStrikeToUserUid),
      },
      requestId,
    });

    return okResponse({ id, status: parsed.status }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
