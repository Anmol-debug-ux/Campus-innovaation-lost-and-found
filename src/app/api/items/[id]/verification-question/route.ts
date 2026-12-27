import { isAdminRole } from '@/config/constants';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { AppError } from '@/server/security/errors';
import { evaluateVerificationAttempts } from '@/server/security/verificationAnswer';
import type { ClaimRequest } from '@/types';

/**
 * Returns ONLY the Finder's public verification question text and the caller's
 * attempt/lockout status. NEVER returns the answer, salt, or hash.
 * Supports optional `?claimId=` for claim-scoped Lost-item "I Found This" offers.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    if (!isAdminReady()) {
      return okResponse({ hasQuestion: false, question: null }, { requestId });
    }
    const { id } = await context.params;
    const url = new URL(request.url);
    const claimId = url.searchParams.get('claimId')?.trim() || null;
    const db = getAdminDb();

    if (claimId) {
      const [session, claimSnap, claimSecretSnap] = await Promise.all([
        getOptionalSession(request).catch(() => null),
        db.collection('claims').doc(claimId).get(),
        db.collection('claimVerificationSecrets').doc(claimId).get(),
      ]);

      if (claimSecretSnap.exists) {
        if (!session) throw new AppError('UNAUTHENTICATED', 'Authentication required.');
        if (!claimSnap.exists) throw new AppError('NOT_FOUND', 'Claim not found.');
        const claim = claimSnap.data() as ClaimRequest;
        if (
          claim.itemId !== id ||
          (claim.claimantUid !== session.uid &&
            claim.finderUid !== session.uid &&
            !isAdminRole(session.role))
        ) {
          throw new AppError('FORBIDDEN', 'You cannot view this verification question.');
        }

        const secret = claimSecretSnap.data() as { question?: string; version?: number };
        const attemptDoc = await db
          .collection('claimVerificationAttempts')
          .doc(`${claimId}__${session.uid}`)
          .get();
        const attempts = attemptDoc.exists
          ? evaluateVerificationAttempts(
              attemptDoc.data() as { attemptsUsed?: number; lockedUntilMs?: number | null }
            )
          : evaluateVerificationAttempts(null);

        return okResponse(
          {
            hasQuestion: true,
            question: secret.question ?? null,
            version: secret.version ?? 1,
            ...attempts,
          },
          { requestId }
        );
      }
    }

    const [secretSnap, session] = await Promise.all([
      db.collection('itemVerificationSecrets').doc(id).get(),
      getOptionalSession(request).catch(() => null),
    ]);

    if (!secretSnap.exists) {
      return okResponse(
        {
          hasQuestion: false,
          question: null,
          version: 0,
          attemptsUsed: 0,
          attemptsRemaining: 3,
          isLocked: false,
          lockedUntilMs: null,
        },
        { requestId }
      );
    }

    const secret = secretSnap.data() as { question?: string; version?: number };
    let attempts = evaluateVerificationAttempts(null);

    if (session) {
      const attemptDoc = await db
        .collection('claimVerificationAttempts')
        .doc(`${id}__${session.uid}`)
        .get();
      if (attemptDoc.exists) {
        attempts = evaluateVerificationAttempts(
          attemptDoc.data() as { attemptsUsed?: number; lockedUntilMs?: number | null }
        );
      }
    }

    return okResponse(
      {
        hasQuestion: true,
        question: secret.question ?? null,
        version: secret.version ?? 1,
        ...attempts,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
