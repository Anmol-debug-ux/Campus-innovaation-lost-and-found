import { isAdminRole } from '@/config/constants';
import { firestoreClaimRepository } from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { AppError } from '@/server/security/errors';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const claim = await firestoreClaimRepository.getById(id);
    if (!claim) throw new AppError('NOT_FOUND', 'Claim not found.');

    const isClaimant = claim.claimantUid === session.uid;
    const isFinder = claim.finderUid === session.uid;
    const isAdmin = isAdminRole(session.role);

    if (!isClaimant && !isFinder && !isAdmin) {
      throw new AppError('FORBIDDEN', 'You cannot view this claim.');
    }

    if (isFinder && !isClaimant && !isAdmin) {
      return okResponse(
        {
          id: claim.id,
          itemId: claim.itemId,
          status: claim.status,
          createdAt: claim.createdAt,
          updatedAt: claim.updatedAt,
          redactedForFinder: true,
        },
        { requestId }
      );
    }

    if (isClaimant && !isAdmin) {
      const safe = { ...(claim as unknown as Record<string, unknown>) };
      delete safe.suspicionScore;
      delete safe.suspicionSignals;
      return okResponse(safe, { requestId });
    }

    return okResponse(claim, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
