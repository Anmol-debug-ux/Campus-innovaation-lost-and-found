import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase/admin';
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
import {
  extractRawQrToken,
  hashHandoverQrToken,
  validateQrTokenState,
  type QrTokenRecord,
} from '@/server/security/qrHandover';
import type { ClaimRequest, PublicItemReport } from '@/types';

const scanSchema = z.object({
  qrPayload: z.string().trim().min(10).max(200),
});

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const parsed = scanSchema.parse(await request.json());

    const rawToken = extractRawQrToken(parsed.qrPayload);
    if (!rawToken) {
      throw new AppError('VALIDATION_ERROR', 'Unrecognized QR code format.');
    }

    const tokenHash = hashHandoverQrToken(rawToken);
    const db = getAdminDb();
    const tokenSnap = await db.collection('handoverQrTokens').doc(tokenHash).get();
    const tokenRecord = tokenSnap.exists ? (tokenSnap.data() as QrTokenRecord) : null;

    const validation = validateQrTokenState(tokenRecord, session.uid);
    if (!validation.valid) {
      await writeAuditLog({
        actorUid: session.uid,
        actorRole: session.role,
        action: 'qr.scan_failed',
        severity: 'warning',
        targetType: 'handover',
        targetId: tokenRecord?.claimId ?? null,
        ip: getClientIp(request),
        diffSummary: { reasonCode: validation.code },
        requestId,
      });
      throw new AppError(
        validation.code === 'WRONG_FINDER' ? 'FORBIDDEN' : 'CONFLICT',
        validation.message
      );
    }

    const [itemSnap, claimSnap, claimantSnap] = await Promise.all([
      db.collection('itemsPublic').doc(tokenRecord!.itemId).get(),
      db.collection('claims').doc(tokenRecord!.claimId).get(),
      db.collection('users').doc(tokenRecord!.claimantUid).get(),
    ]);

    if (!itemSnap.exists || !claimSnap.exists) {
      throw new AppError('NOT_FOUND', 'Associated item or claim could not be found.');
    }

    const item = itemSnap.data() as PublicItemReport;
    const claim = claimSnap.data() as ClaimRequest;
    if (
      item.status === 'returned' ||
      claim.status === 'withdrawn' ||
      claim.status === 'rejected' ||
      claim.workflowStatus === 'CANCELLED' ||
      claim.workflowStatus === 'RETURNED'
    ) {
      throw new AppError('CONFLICT', 'This claim or item is no longer eligible for handover.');
    }

    // Never expose phone number, email, roll number, or verification answers.
    const claimantDisplay = String(claimantSnap.data()?.displayName ?? 'Verified Claimant');

    return okResponse(
      {
        valid: true,
        claimId: claim.id,
        itemId: item.id,
        reportCode: item.reportCode ?? null,
        itemName: item.name,
        category: item.category,
        locationLabel: item.locationLabel,
        photoUrl: item.photoUrls?.[0]?.url ?? null,
        claimantDisplayName: claimantDisplay,
        expiresAt: tokenRecord!.expiresAt,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
