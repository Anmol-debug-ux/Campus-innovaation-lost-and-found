import crypto from 'node:crypto';
import { getAdminDb } from '@/lib/firebase/admin';
import { adminClaimDecisionSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAdminPermission } from '@/server/auth/session';
import { sendNotification } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { buildDirectionsUrl } from '@/server/security/geo';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('claims:review', request);
    const { id } = await context.params;
    const parsed = adminClaimDecisionSchema.parse(await request.json());

    const db = getAdminDb();
    const claimRef = db.collection('claims').doc(id);
    const claimSnap = await claimRef.get();
    if (!claimSnap.exists) {
      throw new AppError('NOT_FOUND', 'Claim not found.');
    }

    const claim = claimSnap.data() as {
      itemId: string;
      claimantUid: string;
      finderUid: string;
    };

    // Prevent multiple conflicting claims from independently being approved for QR handover.
    if (parsed.decision === 'approve') {
      const siblings = await db
        .collection('claims')
        .where('itemId', '==', claim.itemId)
        .limit(30)
        .get();
      const conflict = siblings.docs.find((d) => {
        if (d.id === id) return false;
        const other = d.data() as { status?: string; workflowStatus?: string };
        return (
          other.workflowStatus === 'READY_FOR_HANDOVER' ||
          other.workflowStatus === 'APPROVED' ||
          other.workflowStatus === 'RETURNED' ||
          other.status === 'handover_pending' ||
          other.status === 'completed'
        );
      });
      if (conflict) {
        throw new AppError(
          'CONFLICT',
          `Another claim (${conflict.id}) is already approved or completed for this item. Reject or cancel it first.`
        );
      }
    }

    const now = new Date().toISOString();
    const batch = db.batch();
    const nextClaimStatus =
      parsed.decision === 'approve'
        ? parsed.handover
          ? 'handover_pending'
          : 'approved'
        : parsed.decision === 'reject'
          ? 'rejected'
          : 'needs_info';
    const nextWorkflowStatus =
      parsed.decision === 'approve'
        ? 'READY_FOR_HANDOVER'
        : parsed.decision === 'reject'
          ? 'REJECTED'
          : 'PENDING_ADMIN_REVIEW';

    batch.update(claimRef, {
      status: nextClaimStatus,
      workflowStatus: nextWorkflowStatus,
      reviewedByUid: session.uid,
      reviewNote: parsed.note ?? null,
      updatedAt: now,
    });

    let handoverId: string | null = null;
    let verificationCodeForParticipants: string | null = null;

    if (parsed.decision === 'approve' && parsed.handover) {
      const handoverRef = db.collection('handovers').doc();
      handoverId = handoverRef.id;
      verificationCodeForParticipants = String(crypto.randomInt(100000, 999999));
      const verificationCodeHash = crypto
        .createHash('sha256')
        .update(`${handoverId}:${verificationCodeForParticipants}`)
        .digest('hex');

      batch.set(handoverRef, {
        id: handoverId,
        claimId: id,
        itemId: claim.itemId,
        claimantUid: claim.claimantUid,
        custodianUid: claim.finderUid,
        meetingSpotLabel: parsed.handover.meetingSpotLabel,
        meetingGeo: parsed.handover.meetingGeo,
        directionsUrl: buildDirectionsUrl(parsed.handover.meetingGeo),
        scheduledWindowStart: parsed.handover.scheduledWindowStart,
        scheduledWindowEnd: parsed.handover.scheduledWindowEnd,
        verificationCodeHash,
        claimantConfirmedAt: null,
        custodianConfirmedAt: null,
        adminWitnessUid: session.uid,
        status: 'scheduled',
      });

      batch.update(db.collection('itemsPublic').doc(claim.itemId), {
        status: 'handover_pending',
        updatedAt: now,
      });
    }

    await batch.commit();

    await sendNotification({
      recipientUid: claim.claimantUid,
      type: parsed.decision === 'approve' && handoverId ? 'handover_scheduled' : 'claim_status_updated',
      title:
        parsed.decision === 'approve'
          ? 'Claim approved'
          : parsed.decision === 'reject'
            ? 'Claim rejected'
            : 'More information requested',
      body:
        parsed.decision === 'approve' && parsed.handover
          ? `Meet at ${parsed.handover.meetingSpotLabel}. Check your claim page for private directions.`
          : parsed.note || `Your claim status is now ${nextClaimStatus}.`,
      actionUrl: `/claims`,
      entityRef: { type: 'claim', id },
    });

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: handoverId ? 'handover.scheduled' : 'claim.decision',
      severity: 'info',
      targetType: 'claim',
      targetId: id,
      ip: getClientIp(request),
      diffSummary: { decision: parsed.decision, nextClaimStatus, handoverId },
      requestId,
    });

    return okResponse(
      {
        id,
        status: nextClaimStatus,
        handoverId,
        handoverCodeIssued: Boolean(verificationCodeForParticipants),
        // Returned strictly once to the authorized approving admin (only SHA-256 hash is stored).
        ...(verificationCodeForParticipants ? { handoverCode: verificationCodeForParticipants } : {}),
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
