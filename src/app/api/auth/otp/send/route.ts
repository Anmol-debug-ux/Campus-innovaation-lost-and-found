import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { otpSendSchema } from '@/lib/validation/schemas';
import { createOtpChallenge } from '@/server/auth/otp';
import { requireAuth } from '@/server/auth/session';
import {
  errorResponse,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    await enforceRateLimit('otp_send_user', session.uid, RATE_LIMIT_POLICIES.otpSendUser);

    const parsed = otpSendSchema.parse(await request.json());
    const userSnap = await getAdminDb().collection('users').doc(session.uid).get();
    const storedPhone = (userSnap.data()?.phoneE164 as string | null) ?? parsed.phoneE164 ?? null;

    const challenge = await createOtpChallenge({
      uid: session.uid,
      purpose: 'student_login',
      phoneE164: storedPhone,
    });

    return okResponse(
      {
        challengeId: challenge.challengeId,
        expiresAtMs: challenge.expiresAtMs,
        provider: 'firebase_phone_auth',
        message: 'Complete Firebase Phone Auth verification and submit the phone ID token.',
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
