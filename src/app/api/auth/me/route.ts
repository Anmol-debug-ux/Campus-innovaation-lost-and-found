import { getOptionalSession, loadSafeUserProfile } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    const session = await getOptionalSession(request);
    if (!session) {
      return okResponse({ authenticated: false, user: null }, { requestId });
    }
    const profile = await loadSafeUserProfile(session.uid);
    return okResponse(
      {
        authenticated: true,
        user: profile,
        claims: session.claims,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
