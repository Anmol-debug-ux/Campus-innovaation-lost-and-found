import { getAdminDb } from '@/lib/firebase/admin';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import type { PrivateItemDetails, PublicItemReport } from '@/types';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('items:moderate', request);
    const db = getAdminDb();
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'pending_review';

    const snap = await db
      .collection('itemsPublic')
      .where('status', '==', status)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const rows = await Promise.all(
      snap.docs.map(async (doc) => {
        const pub = doc.data() as PublicItemReport;
        const privSnap = await db.collection('itemsPrivate').doc(doc.id).get();
        const priv = privSnap.exists ? (privSnap.data() as PrivateItemDetails) : null;
        return { item: pub, privateDetails: priv };
      })
    );

    return okResponse(rows, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
