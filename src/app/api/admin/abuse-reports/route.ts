import { getAdminDb } from '@/lib/firebase/admin';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('abuse:manage', request);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'open';

    const snap = await getAdminDb()
      .collection('abuseReports')
      .where('status', '==', status)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    return okResponse(
      snap.docs.map((d) => ({ id: d.id, ...d.data() })),
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
