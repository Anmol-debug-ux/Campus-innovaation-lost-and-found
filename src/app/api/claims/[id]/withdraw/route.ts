import { getAdminDb } from '@/lib/firebase/admin';
import { firestoreClaimRepository } from '@/lib/firebase/repositories';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAuth } from '@/server/auth/session';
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
    const session = await requireAuth(request);
    const { id } = await context.params;
    const claim = await firestoreClaimRepository.getById(id);
    if (!claim) throw new AppError('NOT_FOUND', 'Claim not found.');
    if (claim.claimantUid !== session.uid) {
      throw new AppError('FORBIDDEN', 'Only the claimant can withdraw this claim.');
    }
    if (
      claim.status === 'completed' ||
      claim.status === 'withdrawn' ||
      claim.workflowStatus === 'RETURNED' ||
      claim.workflowStatus === 'CANCELLED'
    ) {
      throw new AppError('CONFLICT', `Claim cannot be cancelled from status "${claim.workflowStatus ?? claim.status}".`);
    }

    const db = getAdminDb();
    const now = new Date().toISOString();
    const tokensSnap = await db
      .collection('handoverQrTokens')
      .where('claimId', '==', id)
      .limit(10)
      .get();

    const batch = db.batch();
    batch.update(db.collection('claims').doc(id), {
      status: 'withdrawn',
      workflowStatus: 'CANCELLED',
      updatedAt: now,
    });
    let revokedCount = 0;
    for (const d of tokensSnap.docs) {
      if (d.data().status === 'active') {
        batch.update(d.ref, { status: 'revoked', revokedAt: now });
        revokedCount += 1;
      }
    }
    await batch.commit();

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'claim.cancelled',
      severity: 'info',
      targetType: 'claim',
      targetId: id,
      ip: getClientIp(request),
      diffSummary: { revokedQrTokens: revokedCount },
      requestId,
    });

    return okResponse({ id, status: 'withdrawn', workflowStatus: 'CANCELLED', revokedQrTokens: revokedCount }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
