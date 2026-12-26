import { getAdminDb } from '@/lib/firebase/admin';
import { computeCampusAnalytics } from '@/server/analytics/campusHotspots';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import type { PublicItemReport } from '@/types';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('items:moderate', request);
    const snap = await getAdminDb().collection('itemsPublic').limit(500).get();
    const items = snap.docs.map((d) => d.data() as PublicItemReport);
    const summary = computeCampusAnalytics(items);
    return okResponse({ ...summary, sampleItems: items.slice(0, 100) }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
