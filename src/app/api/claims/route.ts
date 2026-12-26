import { getAdminDb } from '@/lib/firebase/admin';
import {
  firestoreClaimRepository,
  listRedactedClaimsForFinder,
} from '@/lib/firebase/repositories';
import { createClaimSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAuth, requireVerifiedUser } from '@/server/auth/session';
import { verifyClaimAnswerSecure } from '@/server/services/claimVerification';
import { sendNotification } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const [submitted, incoming] = await Promise.all([
      firestoreClaimRepository.listByClaimant(session.uid),
      listRedactedClaimsForFinder(session.uid),
    ]);

    return okResponse(
      {
        submitted: submitted.items,
        incomingRedacted: incoming,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const parsed = createClaimSchema.parse(await request.json());

    const db = getAdminDb();
    const secretSnap = await db.collection('itemVerificationSecrets').doc(parsed.itemId).get();
    const hasFinderQuestion = secretSnap.exists;
    const verificationVersion = Number(secretSnap.data()?.version ?? 0);

    // Strip plaintext verificationAnswer before persisting inside claims doc!
    const storedAnswers = hasFinderQuestion
      ? [{ prompt: String(secretSnap.data()?.question ?? 'Verification question'), answer: '[VERIFIED_SERVER_SIDE]' }]
      : parsed.answers;

    const claim = await firestoreClaimRepository.create(
      {
        itemId: parsed.itemId,
        relatedLostItemId: parsed.relatedLostItemId,
        answers: storedAnswers,
        evidencePaths: parsed.evidencePaths,
      },
      session.uid
    );

    // No Admin approval gate before QR handover:
    // - If the Found item has a Finder Q&A, claimant must verify it first.
    // - If not, the claim is immediately ready for direct single-use QR handover.
    // Suspicion flags are still audited for Admin visibility.
    const initialWorkflow = hasFinderQuestion ? 'PENDING_VERIFICATION' : 'READY_FOR_HANDOVER';

    await db.collection('claims').doc(claim.id).update({
      workflowStatus: initialWorkflow,
      verificationPassed: false,
      verificationAttemptsUsed: 0,
      verificationVersion,
      updatedAt: new Date().toISOString(),
    });
    claim.workflowStatus = initialWorkflow;
    claim.verificationVersion = verificationVersion;

    if (claim.status === 'flagged') {
      await writeAuditLog({
        actorUid: session.uid,
        actorRole: session.role,
        action: 'claim.flagged_suspicious',
        severity: 'warning',
        targetType: 'claim',
        targetId: claim.id,
        ip: getClientIp(request),
        diffSummary: {
          suspicionScore: claim.suspicionScore,
          signals: claim.suspicionSignals.map((s) => s.code),
        },
        requestId,
      });
    }

    await sendNotification({
      recipientUid: claim.finderUid,
      type: 'claim_received',
      title: 'Ownership claim received',
      body: 'Someone submitted a claim for an item you reported. Check Claims for updates.',
      actionUrl: `/claims/${claim.id}`,
      entityRef: { type: 'claim', id: claim.id },
      dedupeKey: `claim_received:${claim.id}`,
    });

    // If claimant submitted answer inline, verify it immediately against the hashed secret!
    let verification = null;
    if (hasFinderQuestion && parsed.verificationAnswer) {
      verification = await verifyClaimAnswerSecure({
        claimId: claim.id,
        actorUid: session.uid,
        actorRole: session.role,
        suppliedAnswer: parsed.verificationAnswer,
        ip: getClientIp(request),
        requestId,
      });
      claim.workflowStatus = verification.workflowStatus;
      claim.verificationPassed = verification.passed;
      claim.verificationAttemptsUsed = verification.attemptsUsed;
    }

    return okResponse(
      { ...claim, verification },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
