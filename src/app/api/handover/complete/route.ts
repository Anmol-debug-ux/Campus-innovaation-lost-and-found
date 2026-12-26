import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase/admin';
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
  extractRawQrToken,
  hashHandoverQrToken,
  validateQrTokenState,
  type QrTokenRecord,
} from '@/server/security/qrHandover';
import type { ClaimRequest, PublicItemReport } from '@/types';

const completeSchema = z.object({
  qrPayload: z.string().trim().min(10).max(200),
  confirmedPhysicalHandover: z.literal(true, {
    errorMap: () => ({ message: 'Confirm that you have physically handed over the item.' }),
  }),
});

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const parsed = completeSchema.parse(await request.json());

    const rawToken = extractRawQrToken(parsed.qrPayload);
    if (!rawToken) {
      throw new AppError('VALIDATION_ERROR', 'Invalid QR code format.');
    }

    const tokenHash = hashHandoverQrToken(rawToken);
    const db = getAdminDb();
    const tokenRef = db.collection('handoverQrTokens').doc(tokenHash);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // Atomic transaction guarantees single-use redemption & prevents replay / double handover.
    const result = await db.runTransaction(async (tx) => {
      const tokenSnap = await tx.get(tokenRef);
      const tokenRecord = tokenSnap.exists ? (tokenSnap.data() as QrTokenRecord) : null;

      const validation = validateQrTokenState(tokenRecord, session.uid, nowMs);
      if (!validation.valid) {
        return { ok: false as const, code: validation.code, message: validation.message };
      }

      const claimRef = db.collection('claims').doc(tokenRecord!.claimId);
      const itemRef = db.collection('itemsPublic').doc(tokenRecord!.itemId);
      const [claimSnap, itemSnap] = await Promise.all([tx.get(claimRef), tx.get(itemRef)]);

      if (!claimSnap.exists || !itemSnap.exists) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Claim or item record missing.' };
      }

      const claim = claimSnap.data() as ClaimRequest;
      const item = itemSnap.data() as PublicItemReport;

      if (
        item.status === 'returned' ||
        claim.status === 'withdrawn' ||
        claim.status === 'rejected' ||
        claim.workflowStatus === 'CANCELLED' ||
        claim.workflowStatus === 'RETURNED'
      ) {
        return {
          ok: false as const,
          code: 'ALREADY_USED' as const,
          message: 'This item or claim is already closed or returned.',
        };
      }

      let lostRef: FirebaseFirestore.DocumentReference | null = null;
      if (claim.relatedLostItemId) {
        lostRef = db.collection('itemsPublic').doc(claim.relatedLostItemId);
        const lostSnap = await tx.get(lostRef);
        if (!lostSnap.exists) lostRef = null;
      }

      tx.update(tokenRef, {
        status: 'used',
        usedAt: nowIso,
        usedByUid: session.uid,
      });

      tx.update(claimRef, {
        status: 'completed',
        workflowStatus: 'RETURNED',
        returnedAt: nowIso,
        updatedAt: nowIso,
      });

      tx.update(itemRef, {
        status: 'returned',
        returnedAt: nowIso,
        updatedAt: nowIso,
      });

      if (lostRef) {
        tx.update(lostRef, {
          status: 'returned',
          resolvedByFoundItemId: item.id,
          returnedAt: nowIso,
          updatedAt: nowIso,
        });
      }

      return {
        ok: true as const,
        claimId: claim.id,
        itemId: item.id,
        itemName: item.name,
        claimantUid: claim.claimantUid,
        finderUid: claim.finderUid,
        relatedLostItemId: lostRef ? claim.relatedLostItemId : null,
      };
    });

    if (!result.ok) {
      await writeAuditLog({
        actorUid: session.uid,
        actorRole: session.role,
        action: 'qr.scan_failed',
        severity: 'warning',
        targetType: 'handover',
        ip: getClientIp(request),
        diffSummary: { reasonCode: result.code, stage: 'complete' },
        requestId,
      });
      throw new AppError(
        result.code === 'WRONG_FINDER' ? 'FORBIDDEN' : 'CONFLICT',
        result.message
      );
    }

    // Best-effort revoke any sibling active QR tokens for the returned item.
    const extraTokens = await db
      .collection('handoverQrTokens')
      .where('itemId', '==', result.itemId)
      .limit(20)
      .get();
    const revokeBatch = db.batch();
    let revokedAny = false;
    for (const d of extraTokens.docs) {
      if (d.id !== tokenHash && d.data().status === 'active') {
        revokeBatch.update(d.ref, { status: 'revoked', revokedAt: nowIso });
        revokedAny = true;
      }
    }
    if (revokedAny) await revokeBatch.commit();

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'handover.qr_completed',
      severity: 'info',
      targetType: 'handover',
      targetId: result.claimId,
      ip: getClientIp(request),
      diffSummary: {
        itemId: result.itemId,
        claimId: result.claimId,
        claimantUid: result.claimantUid,
        finderUid: result.finderUid,
        resolvedLostItemId: result.relatedLostItemId,
      },
      requestId,
    });

    await Promise.all([
      sendNotification({
        recipientUid: result.claimantUid,
        type: 'item_returned',
        title: 'Item handover completed!',
        body: `"${result.itemName}" has been marked RETURNED. Thank you for using LostLink.`,
        actionUrl: `/claims/${result.claimId}`,
        entityRef: { type: 'claim', id: result.claimId },
        dedupeKey: `returned:${result.claimId}:${result.claimantUid}`,
      }),
      sendNotification({
        recipientUid: result.finderUid,
        type: 'item_returned',
        title: 'Handover confirmed — item returned!',
        body: `You completed the return of "${result.itemName}". Thanks for helping MMMUT campus!`,
        actionUrl: `/claims/${result.claimId}`,
        entityRef: { type: 'claim', id: result.claimId },
        dedupeKey: `returned:${result.claimId}:${result.finderUid}`,
      }),
    ]);

    return okResponse(
      {
        status: 'RETURNED',
        claimId: result.claimId,
        itemId: result.itemId,
        resolvedLostItemId: result.relatedLostItemId,
        returnedAt: nowIso,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
