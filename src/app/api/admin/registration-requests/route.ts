import { getAdminDb } from '@/lib/firebase/admin';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('registrations:review', request);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'pending';
    const snap = await getAdminDb()
      .collection('registrationRequests')
      .where('status', '==', status)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const items = snap.docs.map((d) => {
      const safe = { ...(d.data() as Record<string, unknown>) };
      // Strip raw phoneE164 and internal rollHmac from admin queue payload.
      delete safe.rollHmac;
      delete safe.phoneE164;
      return safe;
    });

    return okResponse(items, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
