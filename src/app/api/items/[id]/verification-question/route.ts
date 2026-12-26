import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { evaluateVerificationAttempts } from '@/server/security/verificationAnswer';

/**
 * Returns ONLY the Finder's public verification question text and the caller's
 * attempt/lockout status. NEVER returns the answer, salt, or hash.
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
    const db = getAdminDb();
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
