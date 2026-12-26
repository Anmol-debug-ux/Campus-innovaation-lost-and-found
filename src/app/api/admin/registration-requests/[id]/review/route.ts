import { getAdminDb } from '@/lib/firebase/admin';
import { adminReviewRegistrationSchema } from '@/lib/validation/schemas';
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
    const session = await requireAdminPermission('registrations:review', request);
    const { id } = await context.params;
    const parsed = adminReviewRegistrationSchema.parse(await request.json());

    const db = getAdminDb();
    const ref = db.collection('registrationRequests').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'Registration request not found.');
    }

    const reqData = snap.data() as {
      rollHmac: string;
      rollNumberMasked: string;
      department: string;
      batchYear: number;
      phoneLast4: string;
      status: string;
    };

    if (reqData.status !== 'pending') {
      throw new AppError('CONFLICT', 'This registration request has already been reviewed.');
    }

    const now = new Date().toISOString();
    const nextStatus = parsed.decision === 'approve' ? 'approved' : 'rejected';

    const batch = db.batch();
    batch.update(ref, {
      status: nextStatus,
      reviewedByUid: session.uid,
      reviewNote: parsed.note ?? null,
      reviewedAt: now,
    });

    if (parsed.decision === 'approve') {
      batch.set(db.collection('studentEligibility').doc(reqData.rollHmac), {
        rollHmac: reqData.rollHmac,
        rollNumberMasked: reqData.rollNumberMasked,
        department: reqData.department,
        batchYear: reqData.batchYear,
        eligible: true,
        registeredUid: null,
        phoneLast4: reqData.phoneLast4,
        addedByUid: session.uid,
        createdAt: now,
      });
    }

    await batch.commit();

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'registration.reviewed',
      severity: 'info',
      targetType: 'registration',
      targetId: id,
      ip: getClientIp(request),
      diffSummary: { decision: parsed.decision, rollMasked: reqData.rollNumberMasked },
      requestId,
    });

    return okResponse({ id, status: nextStatus }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
