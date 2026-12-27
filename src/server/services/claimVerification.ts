import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import { SUSPICIOUS_CLAIM_FLAG_THRESHOLD } from '@/config/constants';
import { writeAuditLog } from '@/server/audit/logger';
import { notifyAdmins, sendNotification } from '@/server/services/notifications';
import { AppError } from '@/server/security/errors';
import {
  evaluateVerificationAttempts,
  MAX_VERIFICATION_ATTEMPTS,
  VERIFICATION_LOCK_MS,
  verifyVerificationAnswer,
} from '@/server/security/verificationAnswer';
import type { ClaimRequest, ClaimWorkflowStatus, PublicItemReport, UserRole } from '@/types';

export interface VerifyAnswerOutcome {
  passed: boolean;
  workflowStatus: ClaimWorkflowStatus;
  attemptsUsed: number;
  attemptsRemaining: number;
  isLocked: boolean;
  lockedUntilMs: number | null;
  requiresAdminReview: boolean;
  manualReviewReason: string | null;
  message: string;
}

/**
 * Verifies a claimant's answer against the Finder's salted HMAC-SHA256 hash.
 * Enforces max 3 incorrect attempts per claimant per item with a 30-min lock,
 * uses transactional attempt tracking, and NEVER exposes the expected answer.
 */
export async function verifyClaimAnswerSecure(params: {
  claimId: string;
  actorUid: string;
  actorRole: UserRole;
  suppliedAnswer: string;
  ip: string;
  requestId: string;
}): Promise<VerifyAnswerOutcome> {
  const db = getAdminDb();
  const claimRef = db.collection('claims').doc(params.claimId);
  const claimSnap = await claimRef.get();
  if (!claimSnap.exists) {
    throw new AppError('NOT_FOUND', 'Claim not found.');
  }

  const claim = claimSnap.data() as ClaimRequest;
  if (claim.claimantUid !== params.actorUid) {
    throw new AppError('FORBIDDEN', 'Only the claimant can submit a verification answer.');
  }

  if (
    claim.status === 'withdrawn' ||
    claim.status === 'rejected' ||
    claim.status === 'completed' ||
    claim.workflowStatus === 'CANCELLED' ||
    claim.workflowStatus === 'RETURNED'
  ) {
    throw new AppError('CONFLICT', 'This claim is no longer open for verification.');
  }

  const isLostOffer = claim.flowType === 'lost_item_offer';
  const [itemSnap, secretSnap] = await Promise.all([
    db.collection('itemsPublic').doc(claim.itemId).get(),
    isLostOffer
      ? db.collection('claimVerificationSecrets').doc(claim.id).get()
      : db.collection('itemVerificationSecrets').doc(claim.itemId).get(),
  ]);

  if (!itemSnap.exists) {
    throw new AppError('NOT_FOUND', 'Associated item report not found.');
  }
  const item = itemSnap.data() as PublicItemReport;

  if (!secretSnap.exists) {
    throw new AppError(
      'CONFLICT',
      'No Finder verification question is configured. An admin will review your claim manually.'
    );
  }

  const secret = secretSnap.data() as {
    answerSalt: string;
    answerHash: string;
    version: number;
  };

  if (
    claim.verificationVersion &&
    secret.version &&
    claim.verificationVersion !== secret.version
  ) {
    throw new AppError(
      'CONFLICT',
      'The verification question changed. Please submit a new claim to re-verify.'
    );
  }

  const attemptKey = isLostOffer
    ? `${claim.id}__${params.actorUid}`
    : `${claim.itemId}__${params.actorUid}`;
  const attemptRef = db.collection('claimVerificationAttempts').doc(attemptKey);

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Check competing active/passed claims on same item BEFORE deciding auto-readiness.
  const siblingsSnap = await db
    .collection('claims')
    .where('itemId', '==', claim.itemId)
    .limit(25)
    .get();
  const competingPassedOrActive = siblingsSnap.docs.filter((d) => {
    if (d.id === claim.id) return false;
    const other = d.data() as ClaimRequest;
    return (
      other.verificationPassed === true ||
      other.workflowStatus === 'APPROVED' ||
      other.workflowStatus === 'READY_FOR_HANDOVER' ||
      other.workflowStatus === 'PENDING_ADMIN_REVIEW' ||
      other.status === 'approved' ||
      other.status === 'handover_pending'
    );
  });

  const isCorrect = verifyVerificationAnswer(
    params.suppliedAnswer,
    secret.answerSalt,
    secret.answerHash
  );

  // Atomically read & update attempt counter so parallel requests cannot bypass 3-attempt cap.
  const txResult = await db.runTransaction(async (tx) => {
    const attemptSnap = await tx.get(attemptRef);
    const current = attemptSnap.exists
      ? (attemptSnap.data() as {
          attemptsUsed?: number;
          lockedUntilMs?: number | null;
          timestamps?: string[];
        })
      : null;

    const evaluated = evaluateVerificationAttempts(current, nowMs);
    if (evaluated.isLocked) {
      return { lockedAlready: true as const, evaluated };
    }

    if (!isCorrect) {
      const nextUsed = evaluated.attemptsUsed + 1;
      const shouldLock = nextUsed >= MAX_VERIFICATION_ATTEMPTS;
      const nextLockedUntil = shouldLock ? nowMs + VERIFICATION_LOCK_MS : null;
      const nextTimestamps = [...(current?.timestamps ?? []), nowIso].slice(-12);

      tx.set(attemptRef, {
        itemId: claim.itemId,
        claimantUid: params.actorUid,
        attemptsUsed: nextUsed,
        lockedUntilMs: nextLockedUntil,
        timestamps: nextTimestamps,
        updatedAt: nowIso,
      });

      tx.update(claimRef, {
        verificationPassed: false,
        verificationAttemptsUsed: nextUsed,
        workflowStatus: shouldLock ? 'VERIFICATION_FAILED' : 'PENDING_VERIFICATION',
        updatedAt: nowIso,
      });

      return {
        lockedAlready: false as const,
        passed: false as const,
        attemptsUsed: nextUsed,
        attemptsRemaining: Math.max(0, MAX_VERIFICATION_ATTEMPTS - nextUsed),
        isLocked: shouldLock,
        lockedUntilMs: nextLockedUntil,
      };
    }

    // Record advisory risk notes for Admin visibility without blocking direct QR handover.
    const reasons: string[] = [];
    if (item.isHighValue) reasons.push('High-value item');
    if (claim.suspicionScore >= SUSPICIOUS_CLAIM_FLAG_THRESHOLD || claim.status === 'flagged') {
      reasons.push(`Suspicious claim risk (${claim.suspicionScore}/100)`);
    }
    if (competingPassedOrActive.length > 0) {
      reasons.push('Multiple competing claims on this item');
    }
    const requiresAdminReview = false;
    const manualReviewReason = reasons.length > 0 ? reasons.join('; ') : null;
    const nextWorkflow: ClaimWorkflowStatus = 'READY_FOR_HANDOVER';
    const nextLegacyStatus = 'approved';

    tx.set(attemptRef, {
      itemId: claim.itemId,
      claimantUid: params.actorUid,
      attemptsUsed: evaluated.attemptsUsed,
      lockedUntilMs: null,
      passedAt: nowIso,
      timestamps: [...(current?.timestamps ?? []), nowIso].slice(-12),
      updatedAt: nowIso,
    });

    tx.update(claimRef, {
      status: nextLegacyStatus,
      workflowStatus: nextWorkflow,
      verificationPassed: true,
      verificationAttemptsUsed: evaluated.attemptsUsed,
      needsManualReviewReason: manualReviewReason,
      updatedAt: nowIso,
    });

    return {
      lockedAlready: false as const,
      passed: true as const,
      attemptsUsed: evaluated.attemptsUsed,
      attemptsRemaining: evaluated.attemptsRemaining,
      requiresAdminReview,
      manualReviewReason,
      nextWorkflow,
    };
  });

  if (txResult.lockedAlready) {
    throw new AppError(
      'RATE_LIMITED',
      'Maximum verification attempts reached. Please try again after the temporary lock expires.',
      { details: { lockedUntilMs: [String(txResult.evaluated.lockedUntilMs)] } }
    );
  }

  if (!txResult.passed) {
    await writeAuditLog({
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: txResult.isLocked ? 'verification.locked' : 'verification.failed',
      severity: txResult.isLocked ? 'warning' : 'info',
      targetType: 'claim',
      targetId: params.claimId,
      ip: params.ip,
      diffSummary: {
        itemId: claim.itemId,
        attemptsUsed: txResult.attemptsUsed,
        isLocked: txResult.isLocked,
      },
      requestId: params.requestId,
    });

    await sendNotification({
      recipientUid: params.actorUid,
      type: 'verification_failed',
      title: txResult.isLocked ? 'Verification temporarily locked' : 'Verification answer did not match',
      body: txResult.isLocked
        ? 'You reached the 3-attempt limit. Verification is temporarily paused for 30 minutes.'
        : `Your answer did not match. ${txResult.attemptsRemaining} attempt(s) remaining.`,
      actionUrl: `/claims/${params.claimId}`,
      entityRef: { type: 'claim', id: params.claimId },
      channels: ['in_app'],
    });

    return {
      passed: false,
      workflowStatus: txResult.isLocked ? 'VERIFICATION_FAILED' : 'PENDING_VERIFICATION',
      attemptsUsed: txResult.attemptsUsed,
      attemptsRemaining: txResult.attemptsRemaining,
      isLocked: txResult.isLocked,
      lockedUntilMs: txResult.lockedUntilMs,
      requiresAdminReview: false,
      manualReviewReason: null,
      message: txResult.isLocked
        ? 'The answer did not match. Maximum attempts reached — verification is locked for 30 minutes.'
        : `The answer did not match. ${txResult.attemptsRemaining} attempt(s) remaining.`,
    };
  }

  // Passed verification
  await writeAuditLog({
    actorUid: params.actorUid,
    actorRole: params.actorRole,
    action: 'verification.passed',
    severity: txResult.requiresAdminReview ? 'warning' : 'info',
    targetType: 'claim',
    targetId: params.claimId,
    ip: params.ip,
    diffSummary: {
      itemId: claim.itemId,
      requiresAdminReview: txResult.requiresAdminReview,
      reason: txResult.manualReviewReason,
    },
    requestId: params.requestId,
  });

  if (txResult.manualReviewReason) {
    await notifyAdmins({
      type: 'manual_review_required',
      title: 'FYI: Claim verified for QR handover',
      body: `Claim on "${item.name}" passed Q&A and is ready for QR handover (note: ${txResult.manualReviewReason}).`,
      actionUrl: '/admin',
      entityRef: { type: 'claim', id: params.claimId },
      dedupeKey: `manual_review:${params.claimId}`,
      channels: ['in_app'],
    });
  }

  await sendNotification({
    recipientUid: params.actorUid,
    type: 'verification_passed',
    title: 'Answer verified — ready for QR handover',
    body: 'Your answer matched! Open your claim page to generate your single-use 10-minute handover QR code for the Finder to scan.',
    actionUrl: `/claims/${params.claimId}`,
    entityRef: { type: 'claim', id: params.claimId },
    dedupeKey: `verification_passed:${params.claimId}`,
    channels: ['in_app'],
  });

  if (isLostOffer) {
    await sendNotification({
      recipientUid: claim.finderUid,
      type: 'verification_passed',
      title: `Owner verified "${item.name}" — ready to scan QR`,
      body: 'The lost item owner answered your verification question correctly. Scan their 10-minute QR code during handover to mark it RETURNED.',
      actionUrl: `/claims/${params.claimId}`,
      entityRef: { type: 'claim', id: params.claimId },
      dedupeKey: `verification_passed_finder:${params.claimId}`,
      channels: ['in_app'],
    });
  }

  return {
    passed: true,
    workflowStatus: txResult.nextWorkflow,
    attemptsUsed: txResult.attemptsUsed,
    attemptsRemaining: txResult.attemptsRemaining,
    isLocked: false,
    lockedUntilMs: null,
    requiresAdminReview: false,
    manualReviewReason: txResult.manualReviewReason,
    message: 'Verification passed! Generate your single-use handover QR code and show it to the Finder to complete handover.',
  };
}
