import { isAdminRole } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { updateVerificationSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAuth } from '@/server/auth/session';
import { sendNotification } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import {
  hashVerificationAnswer,
  validateVerificationQA,
} from '@/server/security/verificationAnswer';
import type { ClaimRequest } from '@/types';

/**
 * Allows the Finder (or Admin) to update a Found item's verification Q&A.
 * If claims have already started, existing pending verification sessions are
 * invalidated and cancelled with full audit logging.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    const parsed = updateVerificationSchema.parse(await request.json());

    const { question, normalizedAnswer } = validateVerificationQA(
      parsed.verificationQuestion,
      parsed.verificationAnswer
    );

    const db = getAdminDb();
    const [pubSnap, privSnap, secretSnap] = await Promise.all([
      db.collection('itemsPublic').doc(id).get(),
      db.collection('itemsPrivate').doc(id).get(),
      db.collection('itemVerificationSecrets').doc(id).get(),
    ]);

    if (!pubSnap.exists || !privSnap.exists) {
      throw new AppError('NOT_FOUND', 'Item report not found.');
    }

    const priv = privSnap.data() as { reporterUid: string };
    if (priv.reporterUid !== session.uid && !isAdminRole(session.role)) {
      throw new AppError('FORBIDDEN', 'Only the Finder can update this verification question.');
    }

    if (pubSnap.data()?.kind !== 'found') {
      throw new AppError('BAD_REQUEST', 'Verification questions apply only to Found item reports.');
    }

    const prevVersion = Number(secretSnap.data()?.version ?? 0);
    const nextVersion = prevVersion + 1;
    const now = new Date().toISOString();
    const { salt, hash } = hashVerificationAnswer(normalizedAnswer);

    // Find active claims to invalidate pending verification sessions if claims already started.
    const claimsSnap = await db.collection('claims').where('itemId', '==', id).limit(50).get();
    const activeClaimsToCancel: ClaimRequest[] = [];
    for (const doc of claimsSnap.docs) {
      const c = doc.data() as ClaimRequest;
      if (
        c.status !== 'withdrawn' &&
        c.status !== 'rejected' &&
        c.status !== 'completed' &&
        c.workflowStatus !== 'RETURNED' &&
        c.workflowStatus !== 'CANCELLED'
      ) {
        if (
          c.workflowStatus === 'PENDING_VERIFICATION' ||
          c.workflowStatus === 'VERIFICATION_FAILED' ||
          c.status === 'submitted'
        ) {
          activeClaimsToCancel.push(c);
        }
      }
    }

    const batch = db.batch();
    batch.set(db.collection('itemVerificationSecrets').doc(id), {
      itemId: id,
      ownerUid: priv.reporterUid,
      question,
      answerSalt: salt,
      answerHash: hash,
      version: nextVersion,
      updatedAt: now,
      updatedByUid: session.uid,
    });
    batch.update(db.collection('itemsPublic').doc(id), {
      hasVerificationQuestion: true,
      updatedAt: now,
    });
    batch.update(db.collection('itemsPrivate').doc(id), {
      verificationPrompts: [question],
      verificationVersion: nextVersion,
    });

    for (const c of activeClaimsToCancel) {
      batch.update(db.collection('claims').doc(c.id), {
        status: 'withdrawn',
        workflowStatus: 'CANCELLED',
        reviewNote: 'Verification question was updated by the Finder. Please submit a fresh claim.',
        updatedAt: now,
      });
    }
    await batch.commit();

    // Notify cancelled claimants cleanly without revealing the answer.
    await Promise.all(
      activeClaimsToCancel.map((c) =>
        sendNotification({
          recipientUid: c.claimantUid,
          type: 'claim_status_updated',
          title: 'Claim verification reset',
          body: 'The Finder updated the verification question. Your previous pending verification was cancelled.',
          actionUrl: `/item/${id}`,
          entityRef: { type: 'claim', id: c.id },
          dedupeKey: `qa_reset:${c.id}:v${nextVersion}`,
          channels: ['in_app'],
        }).catch(() => false)
      )
    );

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'verification.updated',
      severity: activeClaimsToCancel.length > 0 ? 'warning' : 'info',
      targetType: 'item',
      targetId: id,
      ip: getClientIp(request),
      diffSummary: {
        version: nextVersion,
        invalidatedClaimsCount: activeClaimsToCancel.length,
      },
      requestId,
    });

    return okResponse(
      {
        itemId: id,
        question,
        version: nextVersion,
        invalidatedClaimsCount: activeClaimsToCancel.length,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
