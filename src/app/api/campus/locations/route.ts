import { DEFAULT_CAMPUS_CENTER, DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import type { CampusLocation } from '@/types';

let cachedLocations: { data: CampusLocation[]; expiresAt: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function GET() {
  const requestId = makeRequestId();
  try {
    let locations: CampusLocation[] = [...DEFAULT_CAMPUS_LOCATIONS];

    if (cachedLocations && cachedLocations.expiresAt > Date.now()) {
      locations = cachedLocations.data;
    } else if (isAdminReady()) {
      const snap = await getAdminDb()
        .collection('campusLocations')
        .where('active', '==', true)
        .get();
      if (!snap.empty) {
        locations = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CampusLocation, 'id'>),
        }));
      }
      cachedLocations = { data: locations, expiresAt: Date.now() + CACHE_TTL_MS };
    }

    const res = okResponse(
      { center: DEFAULT_CAMPUS_CENTER, locations },
      { requestId }
    );
    res.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res;
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
