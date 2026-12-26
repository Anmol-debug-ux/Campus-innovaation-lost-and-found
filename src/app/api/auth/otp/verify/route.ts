import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { otpVerifySchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import { verifyOtpChallenge } from '@/server/auth/otp';
import {
  attachSessionCookie,
  loadSafeUserProfile,
} from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    const parsed = otpVerifySchema.parse(await request.json());
    await enforceRateLimit('otp_verify', parsed.challengeId, RATE_LIMIT_POLICIES.otpVerifyUser);

    const challenge = await verifyOtpChallenge({
      challengeId: parsed.challengeId,
      phoneIdToken: parsed.phoneIdToken,
      code: parsed.code,
    });

    const auth = getAdminAuth();
    const db = getAdminDb();
    const userRecord = await auth.getUser(challenge.uid);
    const currentRole =
      (userRecord.customClaims?.role as 'visitor' | 'student' | 'admin' | 'super_admin') ??
      'student';

    await setVerifiedCustomClaims(challenge.uid, {
      role: currentRole,
      verified: true,
      phoneVerified: true,
      permissions: userRecord.customClaims?.permissions as never,
    });

    const now = new Date().toISOString();
    await db.collection('users').doc(challenge.uid).update({
      phoneVerified: true,
      accountStatus: 'active',
      updatedAt: now,
      lastLoginAt: now,
    });

    const rollHmac = (
      await db.collection('users').doc(challenge.uid).get()
    ).data()?.studentMeta?.rollHmac as string | undefined;
    if (rollHmac) {
      await db.collection('rollNumberDirectory').doc(rollHmac).update({
        status: 'active',
        updatedAt: now,
      });
    }

    await writeAuditLog({
      actorUid: challenge.uid,
      actorRole: currentRole,
      action: 'auth.otp_verified',
      severity: 'info',
      targetType: 'auth',
      targetId: challenge.uid,
      ip,
      userAgent: request.headers.get('user-agent'),
      requestId,
    });

    const profile = await loadSafeUserProfile(challenge.uid);
    const customToken = await auth.createCustomToken(challenge.uid, {
      role: currentRole,
      verified: true,
      phoneVerified: true,
    });

    const response = okResponse({ user: profile, customToken }, { requestId });
    if (parsed.phoneIdToken) {
      try {
        const cookieVal = await auth.createSessionCookie(parsed.phoneIdToken, {
          expiresIn: 5 * 24 * 60 * 60 * 1000,
        });
        attachSessionCookie(response, cookieVal);
      } catch {
        // Client exchanges customToken via /api/auth/session if phone token belonged to another session.
      }
    }
    return response;
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
