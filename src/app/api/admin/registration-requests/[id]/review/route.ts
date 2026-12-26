import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { adminReviewRegistrationSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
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
      uid?: string | null;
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
        registeredUid: reqData.uid ?? null,
        phoneLast4: reqData.phoneLast4,
        addedByUid: session.uid,
        createdAt: now,
      });

      // Enable the Auth user created at signup so their exact password works immediately!
      if (reqData.uid) {
        const auth = getAdminAuth();
        await auth.updateUser(reqData.uid, { disabled: false }).catch(() => undefined);
        await setVerifiedCustomClaims(reqData.uid, {
          role: 'student',
          verified: true,
          phoneVerified: true,
        });
        batch.update(db.collection('rollNumberDirectory').doc(reqData.rollHmac), {
          status: 'active',
          updatedAt: now,
        });
        batch.update(db.collection('users').doc(reqData.uid), {
          accountStatus: 'active',
          phoneVerified: true,
          updatedAt: now,
        });
      }
    } else if (parsed.decision === 'reject' && reqData.uid) {
      batch.update(db.collection('rollNumberDirectory').doc(reqData.rollHmac), {
        status: 'disabled',
        updatedAt: now,
      });
      batch.update(db.collection('users').doc(reqData.uid), {
        accountStatus: 'disabled',
        updatedAt: now,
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
      diffSummary: {
        decision: parsed.decision,
        rollMasked: reqData.rollNumberMasked,
        accountActivated: Boolean(parsed.decision === 'approve' && reqData.uid),
      },
      requestId,
    });

    return okResponse(
      {
        id,
        status: nextStatus,
        accountActivated: Boolean(parsed.decision === 'approve' && reqData.uid),
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
