import { getAdminAuth } from '@/lib/firebase/admin';
import { writeAuditLog } from '@/server/audit/logger';
import { clearSessionCookie, getOptionalSession, invalidateSessionCache } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const url = new URL(request.url);
    const allDevices = url.searchParams.get('allDevices') === 'true';

    let session = null;
    try {
      session = await getOptionalSession(request);
    } catch {
      session = null;
    }

    if (session && allDevices) {
      await getAdminAuth().revokeRefreshTokens(session.uid);
      invalidateSessionCache(session.uid);
      await writeAuditLog({
        actorUid: session.uid,
        actorRole: session.role,
        action: 'auth.logout_all_devices',
        severity: 'info',
        targetType: 'auth',
        targetId: session.uid,
        ip: getClientIp(request),
        requestId,
      });
    }

    const response = okResponse({ loggedOut: true, allDevices }, { requestId });
    clearSessionCookie(response);
    return response;
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
