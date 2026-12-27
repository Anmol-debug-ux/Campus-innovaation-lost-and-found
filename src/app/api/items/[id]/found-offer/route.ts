import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase/admin';
import { writeAuditLog } from '@/server/audit/logger';
import { requireVerifiedUser } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { scrubSensitiveText } from '@/server/security/piiScrubber';
import {
  hashVerificationAnswer,
  validateVerificationQA,
} from '@/server/security/verificationAnswer';
import { sendNotification } from '@/server/services/notifications';
import {
  PUBLIC_VISIBLE_STATUSES,
  type ClaimRequest,
  type PrivateItemDetails,
  type PublicItemReport,
} from '@/types';

const foundOfferSchema = z.object({
  verificationQuestion: z.string().trim().min(8).max(200),
  verificationAnswer: z.string().trim().min(2).max(100),
  note: z.string().trim().max(300).optional(),
});

const ACTIVE_OFFER_STATUSES = new Set([
  'PENDING_VERIFICATION',
  'VERIFICATION_PASSED',
  'PENDING_ADMIN_REVIEW',
  'APPROVED',
  'READY_FOR_HANDOVER',
]);

/**
 * Reverse Lost->Found flow: a Finder sees a public Lost item report and sends
 * an "I Found This" offer with a private verification Q&A.
 *
 * Role mapping intentionally reuses existing Claim/QR handover infrastructure:
 *   - claimantUid = Lost item Owner (answers Finder's Q&A & generates 10-min QR)
 *   - finderUid   = Caller / Finder (sets Q&A secret, scans Owner's QR & confirms return)
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const { id: itemId } = await context.params;
    const parsed = foundOfferSchema.parse(await request.json());

    const qa = validateVerificationQA(
      parsed.verificationQuestion,
      parsed.verificationAnswer
    );

    const db = getAdminDb();
    const [pubSnap, privSnap, existingSnap] = await Promise.all([
      db.collection('itemsPublic').doc(itemId).get(),
      db.collection('itemsPrivate').doc(itemId).get(),
      db.collection('claims').where('itemId', '==', itemId).limit(30).get(),
    ]);

    if (!pubSnap.exists || !privSnap.exists) {
      throw new AppError('NOT_FOUND', 'Lost item report not found.');
    }

    const item = pubSnap.data() as PublicItemReport;
    const priv = privSnap.data() as PrivateItemDetails;

    if (item.kind !== 'lost') {
      throw new AppError(
        'VALIDATION_ERROR',
        'Use the ownership claim flow for found item reports.'
      );
    }

    if (
      !PUBLIC_VISIBLE_STATUSES.includes(item.status) ||
      item.status === 'returned' ||
      item.status === 'archived'
    ) {
      throw new AppError(
        'CONFLICT',
        'This lost item report is no longer open for return offers.'
      );
    }

    if (priv.reporterUid === session.uid) {
      throw new AppError(
        'CONFLICT',
        'You cannot submit a found-item offer on your own lost report.'
      );
    }

    const duplicate = existingSnap.docs.find((d) => {
      const c = d.data() as ClaimRequest;
      return (
        c.flowType === 'lost_item_offer' &&
        c.finderUid === session.uid &&
        c.status !== 'withdrawn' &&
        c.status !== 'rejected' &&
        c.status !== 'completed' &&
        (!c.workflowStatus || ACTIVE_OFFER_STATUSES.has(c.workflowStatus))
      );
    });
    if (duplicate) {
      throw new AppError(
        'CONFLICT',
        'You already have an active return offer on this lost item.',
        { details: { claimId: [duplicate.id] } }
      );
    }

    const nowIso = new Date().toISOString();
    const claimRef = db.collection('claims').doc();
    const secretRef = db.collection('claimVerificationSecrets').doc(claimRef.id);
    const hashed = hashVerificationAnswer(qa.normalizedAnswer);
    const cleanNote = parsed.note
      ? scrubSensitiveText(parsed.note).sanitized
      : null;

    const claimDoc: ClaimRequest = {
      id: claimRef.id,
      itemId,
      relatedLostItemId: null,
      flowType: 'lost_item_offer',
      offerNote: cleanNote,
      claimantUid: priv.reporterUid, // Loster / Owner verifies Q&A & shows QR
      finderUid: session.uid, // Finder created Q&A & scans QR
      answers: [
        {
          prompt: qa.question,
          answer: '[AWAITING_OWNER_VERIFICATION]',
        },
      ],
      evidencePaths: [],
      status: 'submitted',
      workflowStatus: 'PENDING_VERIFICATION',
      verificationPassed: false,
      verificationAttemptsUsed: 0,
      verificationVersion: 1,
      needsManualReviewReason: null,
      returnedAt: null,
      suspicionScore: 0,
      suspicionSignals: [],
      reviewedByUid: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const batch = db.batch();
    batch.set(claimRef, claimDoc);
    batch.set(secretRef, {
      claimId: claimRef.id,
      itemId,
      finderUid: session.uid,
      question: qa.question,
      answerSalt: hashed.salt,
      answerHash: hashed.hash,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await batch.commit();

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'lost_offer.created',
      severity: 'info',
      targetType: 'claim',
      targetId: claimRef.id,
      ip: getClientIp(request),
      diffSummary: {
        itemId,
        flowType: 'lost_item_offer',
        hasNote: Boolean(cleanNote),
      },
      requestId,
    });

    await sendNotification({
      recipientUid: priv.reporterUid,
      type: 'claim_received',
      title: `Someone found your lost item: "${item.name}"`,
      body: 'Open your claim page to answer the Finder’s verification question and unlock your single-use handover QR code.',
      actionUrl: `/claims/${claimRef.id}`,
      entityRef: { type: 'claim', id: claimRef.id },
      dedupeKey: `lost_offer:${claimRef.id}`,
      channels: ['in_app'],
    });

    return okResponse(
      {
        id: claimRef.id,
        itemId,
        flowType: 'lost_item_offer',
        workflowStatus: 'PENDING_VERIFICATION',
        question: qa.question,
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
