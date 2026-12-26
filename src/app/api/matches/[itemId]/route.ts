import { isAdminRole } from '@/config/constants';
import {
  createFirestoreItemRepository,
  firestoreMatchRepository,
} from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { AppError } from '@/server/security/errors';

export async function GET(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const { itemId } = await context.params;
    const itemRepo = createFirestoreItemRepository(session.role);
    const [pub, priv] = await Promise.all([
      itemRepo.getPublicById(itemId),
      itemRepo.getPrivateById(itemId),
    ]);

    if (!pub || !priv) {
      throw new AppError('NOT_FOUND', 'Item report not found.');
    }

    if (priv.reporterUid !== session.uid && !isAdminRole(session.role)) {
      throw new AppError('FORBIDDEN', 'Only the report owner or admin can view private match suggestions.');
    }

    const matches = await firestoreMatchRepository.listForItem(itemId, pub.kind);
    return okResponse(matches, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
