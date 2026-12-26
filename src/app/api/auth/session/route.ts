import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { sessionCreateSchema } from '@/lib/validation/schemas';
import {
  attachSessionCookie,
  createSessionCookieValue,
  loadSafeUserProfile,
} from '@/server/auth/session';
import { verifyAppCheckIfEnabled } from '@/server/security/appCheck';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { enforceRateLimit } from '@/server/security/rateLimit';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    await verifyAppCheckIfEnabled(request);
    await enforceRateLimit('session_create_ip', ip, RATE_LIMIT_POLICIES.sessionCreateIp);

    const parsed = sessionCreateSchema.parse(await request.json());
    const auth = getAdminAuth();
    const decoded = await auth.verifyIdToken(parsed.idToken, true);

    const db = getAdminDb();
    const userRef = db.collection('users').doc(decoded.uid);
    const snap = await userRef.get();
    if (snap.exists) {
      const status = snap.data()?.accountStatus;
      if (status === 'disabled' || status === 'deleted') {
        throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
      }
      await userRef.update({
        emailVerified: Boolean(decoded.email_verified),
        lastLoginAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    const cookieValue = await createSessionCookieValue(parsed.idToken);
    const profile = await loadSafeUserProfile(decoded.uid);
    const response = okResponse({ user: profile }, { requestId });
    attachSessionCookie(response, cookieValue);
    return response;
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
