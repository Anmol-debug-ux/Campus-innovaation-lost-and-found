import { firestoreNotificationRepository } from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const url = new URL(request.url);
    const unreadOnly = url.searchParams.get('unreadOnly') === 'true';
    const cursor = url.searchParams.get('cursor') ?? undefined;
    const limitParam = Number(url.searchParams.get('limit') ?? 20);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 20;

    const result = await firestoreNotificationRepository.listForUser(session.uid, {
      unreadOnly,
      cursor,
      limit,
    });

    return okResponse(result.items, {
      requestId,
      meta: { nextCursor: result.nextCursor },
    });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
