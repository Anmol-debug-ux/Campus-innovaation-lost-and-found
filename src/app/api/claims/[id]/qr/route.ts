import QRCode from 'qrcode';
import { getAdminDb } from '@/lib/firebase/admin';
import { writeAuditLog } from '@/server/audit/logger';
import { requireVerifiedUser } from '@/server/auth/session';
import { sendNotification } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { generateHandoverQrToken, QR_TTL_MS } from '@/server/security/qrHandover';
import type { ClaimRequest, PublicItemReport } from '@/types';

const ELIGIBLE_CLAIM_WORKFLOWS = new Set(['VERIFICATION_PASSED', 'APPROVED', 'READY_FOR_HANDOVER']);
const ELIGIBLE_LEGACY_STATUSES = new Set(['approved', 'handover_pending']);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const { id } = await context.params;
    const db = getAdminDb();

    const claimRef = db.collection('claims').doc(id);
    const claimSnap = await claimRef.get();
    if (!claimSnap.exists) throw new AppError('NOT_FOUND', 'Claim not found.');

    const claim = claimSnap.data() as ClaimRequest;
    if (claim.claimantUid !== session.uid) {
      throw new AppError('FORBIDDEN', 'Only the verified claimant can generate a handover QR.');
    }

    if (
      claim.status === 'withdrawn' ||
      claim.status === 'rejected' ||
      claim.status === 'completed' ||
      claim.workflowStatus === 'CANCELLED' ||
      claim.workflowStatus === 'REJECTED' ||
      claim.workflowStatus === 'RETURNED'
    ) {
      throw new AppError('CONFLICT', 'This claim is not eligible for a handover QR code.');
    }

    const isLostOffer = claim.flowType === 'lost_item_offer';
    const [itemSnap, secretSnap, siblingsSnap] = await Promise.all([
      db.collection('itemsPublic').doc(claim.itemId).get(),
      isLostOffer
        ? db.collection('claimVerificationSecrets').doc(claim.id).get()
        : db.collection('itemVerificationSecrets').doc(claim.itemId).get(),
      db.collection('claims').where('itemId', '==', claim.itemId).limit(30).get(),
    ]);

    if (!itemSnap.exists) throw new AppError('NOT_FOUND', 'Associated item was not found.');
    const item = itemSnap.data() as PublicItemReport;
    if (item.status === 'returned' || item.status === 'archived') {
      throw new AppError('CONFLICT', 'This item has already been returned or archived.');
    }

    // No extra Admin approval gate before QR handover:
    // if the item has a Finder Q&A, claimant must pass it; otherwise any active claim may generate a QR.
    const isEligible =
      Boolean(claim.verificationPassed) ||
      (claim.workflowStatus && ELIGIBLE_CLAIM_WORKFLOWS.has(claim.workflowStatus)) ||
      (!claim.workflowStatus && ELIGIBLE_LEGACY_STATUSES.has(claim.status)) ||
      !secretSnap.exists;

    if (!isEligible) {
      throw new AppError(
        'CONFLICT',
        'Please answer the Finder’s verification question correctly before generating your handover QR.'
      );
    }

    // Only block if another claim has ALREADY completed physical handover.
    const alreadyReturned = siblingsSnap.docs.find((d) => {
      if (d.id === claim.id) return false;
      const other = d.data() as ClaimRequest;
      return other.workflowStatus === 'RETURNED' || other.status === 'completed';
    });
    if (alreadyReturned) {
      throw new AppError(
        'CONFLICT',
        'This item has already been handed over to another claimant.'
      );
    }

    // Revoke any prior active QR tokens for this claim.
    const existingTokensSnap = await db
      .collection('handoverQrTokens')
      .where('claimId', '==', claim.id)
      .limit(10)
      .get();

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const minted = generateHandoverQrToken(now, QR_TTL_MS);

    const batch = db.batch();
    let revokedCount = 0;
    for (const doc of existingTokensSnap.docs) {
      if (doc.data().status === 'active') {
        batch.update(doc.ref, { status: 'revoked', revokedAt: nowIso });
        revokedCount += 1;
      }
    }

    batch.set(db.collection('handoverQrTokens').doc(minted.tokenHash), {
      tokenHash: minted.tokenHash,
      claimId: claim.id,
      itemId: claim.itemId,
      claimantUid: claim.claimantUid,
      finderUid: claim.finderUid,
      status: 'active',
      expiresAtMs: minted.expiresAtMs,
      expiresAt: minted.expiresAt,
      createdAt: nowIso,
      usedAt: null,
      usedByUid: null,
    });

    if (claim.workflowStatus !== 'READY_FOR_HANDOVER') {
      batch.update(claimRef, {
        workflowStatus: 'READY_FOR_HANDOVER',
        updatedAt: nowIso,
      });
    }
    await batch.commit();

    const qrDataUrl = await QRCode.toDataURL(minted.qrPayload, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#FFFFFF' },
    });

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'qr.generated',
      severity: 'info',
      targetType: 'claim',
      targetId: claim.id,
      ip: getClientIp(request),
      diffSummary: {
        itemId: claim.itemId,
        revokedPrevious: revokedCount,
        expiresAt: minted.expiresAt,
      },
      requestId,
    });

    await sendNotification({
      recipientUid: session.uid,
      type: 'qr_generated',
      title: 'Handover QR ready (10 min)',
      body: `Your single-use QR code for "${item.name}" is active for 10 minutes. Show it to the Finder at handover.`,
      actionUrl: `/claims/${claim.id}`,
      entityRef: { type: 'claim', id: claim.id },
      dedupeKey: `qr_generated:${minted.tokenHash.slice(0, 12)}`,
      channels: ['in_app'],
    });

    return okResponse(
      {
        qrPayload: minted.qrPayload,
        qrDataUrl,
        expiresAt: minted.expiresAt,
        expiresAtMs: minted.expiresAtMs,
        ttlSeconds: Math.floor(QR_TTL_MS / 1000),
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
