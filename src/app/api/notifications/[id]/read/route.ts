import { firestoreNotificationRepository } from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    await firestoreNotificationRepository.markRead(id, session.uid);
    return okResponse({ id, read: true }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
