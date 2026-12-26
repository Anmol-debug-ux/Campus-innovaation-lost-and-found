import { isAdminRole } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import {
  createFirestoreItemRepository,
  firestoreMatchRepository,
} from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import type { MatchCandidate } from '@/types';

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { matchId } = await context.params;

    const snap = await getAdminDb().collection('matches').doc(matchId).get();
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'Match suggestion not found.');
    }

    const match = snap.data() as MatchCandidate;
    const itemRepo = createFirestoreItemRepository(session.role);
    const [lostPriv, foundPriv] = await Promise.all([
      itemRepo.getPrivateById(match.lostItemId),
      itemRepo.getPrivateById(match.foundItemId),
    ]);

    const isParticipant =
      lostPriv?.reporterUid === session.uid || foundPriv?.reporterUid === session.uid;

    if (!isParticipant && !isAdminRole(session.role)) {
      throw new AppError('FORBIDDEN', 'You cannot dismiss this match.');
    }

    await firestoreMatchRepository.dismiss(matchId);
    return okResponse({ matchId, status: 'dismissed' }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
