import { getAdminDb } from '@/lib/firebase/admin';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('claims:review', request);
    const url = new URL(request.url);
    const status = url.searchParams.get('status');

    let q: FirebaseFirestore.Query = getAdminDb()
      .collection('claims')
      .orderBy('createdAt', 'desc')
      .limit(50);

    if (status) {
      q = q.where('status', '==', status);
    }

    const snap = await q.get();
    return okResponse(
      snap.docs.map((d) => ({ id: d.id, ...d.data() })),
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
