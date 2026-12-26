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

    const allowed =
      claim.claimantUid === session.uid ||
      claim.finderUid === session.uid ||
      isAdminRole(session.role);
    if (!allowed) throw new AppError('FORBIDDEN', 'You cannot view this handover.');

    const handover = await firestoreClaimRepository.getHandoverByClaim(id);
    if (!handover) {
      throw new AppError('NOT_FOUND', 'Handover has not been scheduled for this claim yet.');
    }
    return okResponse(handover, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
