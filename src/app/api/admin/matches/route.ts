import { getAdminDb } from '@/lib/firebase/admin';
import { requireAdminPermission } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import type { MatchCandidate, PublicItemReport } from '@/types';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireAdminPermission('items:moderate', request);
    const db = getAdminDb();
    const snap = await db.collection('matches').orderBy('score', 'desc').limit(50).get();

    const rows = await Promise.all(
      snap.docs.map(async (d) => {
        const m = d.data() as MatchCandidate;
        const [lostSnap, foundSnap] = await Promise.all([
          db.collection('itemsPublic').doc(m.lostItemId).get(),
          db.collection('itemsPublic').doc(m.foundItemId).get(),
        ]);
        const lost = lostSnap.exists ? (lostSnap.data() as PublicItemReport) : null;
        const found = foundSnap.exists ? (foundSnap.data() as PublicItemReport) : null;
        return {
          ...m,
          lostItemName: lost?.name ?? m.lostItemId,
          foundItemName: found?.name ?? m.foundItemId,
          lostLocation: lost?.locationLabel ?? '',
          foundLocation: found?.locationLabel ?? '',
        };
      })
    );

    return okResponse(rows, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
