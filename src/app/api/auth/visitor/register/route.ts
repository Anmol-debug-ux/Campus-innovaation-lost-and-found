import { DEFAULT_NOTIFICATION_PREFS, RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { visitorRegisterSchema } from '@/lib/validation/schemas';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import { verifyAppCheckIfEnabled } from '@/server/security/appCheck';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';
import { AppError } from '@/server/security/errors';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    await verifyAppCheckIfEnabled(request);
    await enforceRateLimit('visitor_register_ip', ip, RATE_LIMIT_POLICIES.registerIp);

    const parsed = visitorRegisterSchema.parse(await request.json());
    const auth = getAdminAuth();
    let userRecord;
    try {
      userRecord = await auth.createUser({
        email: parsed.email,
        password: parsed.password,
        displayName: parsed.displayName,
        emailVerified: false,
      });
    } catch (authErr) {
      const code = (authErr as { code?: string })?.code;
      if (code === 'auth/email-already-exists') {
        throw new AppError('CONFLICT', 'An account with this email address already exists.');
      }
      if (code === 'auth/invalid-password') {
        throw new AppError('VALIDATION_ERROR', 'Password does not meet security requirements.');
      }
      throw authErr;
    }

    // Server always assigns visitor role — ignores any role supplied by client.
    await setVerifiedCustomClaims(userRecord.uid, {
      role: 'visitor',
      verified: false,
      phoneVerified: false,
    });

    const now = new Date().toISOString();
    await getAdminDb().collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      role: 'visitor',
      accountStatus: 'pending_verification',
      displayName: parsed.displayName,
      email: parsed.email,
      emailVerified: false,
      phoneE164: null,
      phoneLast4: null,
      phoneVerified: false,
      studentMeta: null,
      adminMeta: null,
      notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
      fcmTokens: [],
      strikeCount: 0,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    });

    return okResponse(
      {
        uid: userRecord.uid,
        requiresEmailVerification: true,
        message: 'Account created. Sign in and verify your email address before posting.',
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
