import { listUsersForAdmin } from '@/lib/firebase/repositories';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('users:read', request);
    const url = new URL(request.url);
    const result = await listUsersForAdmin({
      role: url.searchParams.get('role') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
      cursor: url.searchParams.get('cursor') ?? undefined,
      limit: Number(url.searchParams.get('limit') ?? 20) || 20,
    });
    return okResponse(result.items, {
      requestId,
      meta: { nextCursor: result.nextCursor },
    });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
