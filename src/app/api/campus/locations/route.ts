import { DEFAULT_CAMPUS_CENTER, DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import type { CampusLocation } from '@/types';

export async function GET() {
  const requestId = makeRequestId();
  try {
    let locations: CampusLocation[] = [...DEFAULT_CAMPUS_LOCATIONS];

    if (isAdminReady()) {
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
    }

    return okResponse(
      { center: DEFAULT_CAMPUS_CENTER, locations },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
