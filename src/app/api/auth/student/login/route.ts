import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { studentLoginSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import {
  attachSessionCookie,
  createSessionCookieValue,
  loadSafeUserProfile,
  verifyPasswordViaIdentityToolkit,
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
import { hashRollNumber, validateRollNumber } from '@/server/security/rollNumber';
import type { StudentLoginResult } from '@/types';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    await verifyAppCheckIfEnabled(request);
    await enforceRateLimit('student_login_ip', ip, RATE_LIMIT_POLICIES.studentLoginIp);

    const rawBody = await request.json();
    const parsed = studentLoginSchema.parse(rawBody);
    const normalizedRoll = validateRollNumber(parsed.rollNumber);
    const rollHmac = hashRollNumber(normalizedRoll);

    await enforceRateLimit('student_login_roll', rollHmac, RATE_LIMIT_POLICIES.studentLoginRoll);

    const db = getAdminDb();
    const dirSnap = await db.collection('rollNumberDirectory').doc(rollHmac).get();

    // Generic error to prevent roll-number enumeration.
    if (!dirSnap.exists) {
      await writeAuditLog({
        actorUid: null,
        actorRole: 'anonymous',
        action: 'auth.student_login_failed',
        severity: 'warning',
        targetType: 'auth',
        ip,
        userAgent: request.headers.get('user-agent'),
        diffSummary: { reason: 'directory_miss' },
        requestId,
      });
      throw new AppError('INVALID_CREDENTIALS', 'Invalid roll number or password.');
    }

    const dir = dirSnap.data() as {
      uid: string;
      internalEmail: string;
      status: string;
    };

    if (dir.status === 'disabled' || dir.status === 'deleted') {
      throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
    }

    // Password check delegated strictly to Firebase Auth Identity Toolkit (scrypt).
    const { idToken, localId } = await verifyPasswordViaIdentityToolkit(
      dir.internalEmail,
      parsed.password
    );

    const auth = getAdminAuth();
    const userRecord = await auth.getUser(localId);
    if (userRecord.disabled) {
      throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
    }

    const profile = await loadSafeUserProfile(localId);
    if (!profile) {
      throw new AppError('INTERNAL_ERROR', 'User profile record is missing.');
    }

    const userSnap = await db.collection('users').doc(localId).get();
    const userData = userSnap.data();

    // OTP verification removed: upgrade any legacy pending_otp student account seamlessly.
    if (
      profile.role === 'student' &&
      (userData?.accountStatus === 'pending_otp' || !userRecord.customClaims?.verified)
    ) {
      await setVerifiedCustomClaims(localId, {
        role: 'student',
        verified: true,
        phoneVerified: true,
      });
      await db.collection('users').doc(localId).update({
        accountStatus: 'active',
        phoneVerified: true,
        updatedAt: new Date().toISOString(),
      });
      if (dir.status === 'pending_otp') {
        await db.collection('rollNumberDirectory').doc(rollHmac).update({
          status: 'active',
          updatedAt: new Date().toISOString(),
        });
      }
      profile.accountStatus = 'active';
      profile.phoneVerified = true;
    }

    const sessionCookie = await createSessionCookieValue(idToken);
    const updatedClaims = (await auth.getUser(localId)).customClaims ?? {};
    const customToken = await auth.createCustomToken(localId, updatedClaims);

    await db.collection('users').doc(localId).update({
      lastLoginAt: new Date().toISOString(),
    });

    await writeAuditLog({
      actorUid: localId,
      actorRole: profile.role,
      action: 'auth.student_login_success',
      severity: 'info',
      targetType: 'auth',
      targetId: localId,
      ip,
      userAgent: request.headers.get('user-agent'),
      requestId,
    });

    const result: StudentLoginResult = {
      user: profile,
      requiresOtp: false,
      customToken,
    };

    const response = okResponse(result, { requestId });
    attachSessionCookie(response, sessionCookie);
    return response;
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
