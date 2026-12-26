import { getAdminDb } from '@/lib/firebase/admin';
import { firestoreClaimRepository } from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    const claim = await firestoreClaimRepository.getById(id);
    if (!claim) throw new AppError('NOT_FOUND', 'Claim not found.');
    if (claim.claimantUid !== session.uid) {
      throw new AppError('FORBIDDEN', 'Only the claimant can withdraw this claim.');
    }
    if (claim.status === 'completed' || claim.status === 'withdrawn') {
      throw new AppError('CONFLICT', `Claim cannot be withdrawn from status "${claim.status}".`);
    }

    await getAdminDb().collection('claims').doc(id).update({
      status: 'withdrawn',
      updatedAt: new Date().toISOString(),
    });
    return okResponse({ id, status: 'withdrawn' }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
