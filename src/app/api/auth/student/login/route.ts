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
import { enforceRateLimit, resetRateLimit } from '@/server/security/rateLimit';
import { hashRollNumber, validateRollNumber } from '@/server/security/rollNumber';
import type { StudentLoginResult } from '@/types';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    const [, rawBody] = await Promise.all([
      verifyAppCheckIfEnabled(request),
      request.json(),
    ]);

    const parsed = studentLoginSchema.parse(rawBody);
    const normalizedRoll = validateRollNumber(parsed.rollNumber);
    const rollHmac = hashRollNumber(normalizedRoll);

    const db = getAdminDb();

    // Run rate-limit checks and directory lookup in parallel for low latency.
    const [, , dirSnap] = await Promise.all([
      enforceRateLimit('student_login_ip', ip, RATE_LIMIT_POLICIES.studentLoginIp),
      enforceRateLimit('student_login_roll', rollHmac, RATE_LIMIT_POLICIES.studentLoginRoll),
      db.collection('rollNumberDirectory').doc(rollHmac).get(),
    ]);

    // Generic error to prevent roll-number enumeration — except guide legacy approved
    // roll numbers that were created before password persistence on approval was added.
    if (!dirSnap.exists) {
      const eligSnap = await db.collection('studentEligibility').doc(rollHmac).get();
      if (eligSnap.exists && eligSnap.data()?.eligible === true && !eligSnap.data()?.registeredUid) {
        throw new AppError(
          'CONFLICT',
          'Your roll number is approved, but your password was not saved yet. Submit "Create an account" (/register) once with this roll number to activate login immediately.'
        );
      }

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

    if (dir.status === 'pending_approval') {
      throw new AppError(
        'FORBIDDEN',
        'Your registration request is pending Admin approval. Please try logging in once approved.'
      );
    }
    if (dir.status === 'disabled' || dir.status === 'deleted') {
      throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
    }

    // Password check delegated strictly to Firebase Auth Identity Toolkit (scrypt).
    const { idToken, localId } = await verifyPasswordViaIdentityToolkit(
      dir.internalEmail,
      parsed.password
    );

    const auth = getAdminAuth();
    // Parallelize profile, auth record, and session cookie creation.
    const [userRecord, profile, sessionCookie] = await Promise.all([
      auth.getUser(localId),
      loadSafeUserProfile(localId),
      createSessionCookieValue(idToken),
    ]);

    if (userRecord.disabled) {
      throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
    }
    if (!profile) {
      throw new AppError('INTERNAL_ERROR', 'User profile record is missing.');
    }

    const nowIso = new Date().toISOString();
    let claimsForToken = userRecord.customClaims ?? {};

    // Upgrade any legacy pending_otp student account seamlessly on login.
    if (
      profile.role === 'student' &&
      (profile.accountStatus === 'pending_otp' || !claimsForToken.verified)
    ) {
      claimsForToken = {
        role: 'student',
        verified: true,
        phoneVerified: true,
      };
      await Promise.all([
        setVerifiedCustomClaims(localId, {
          role: 'student',
          verified: true,
          phoneVerified: true,
        }),
        db.collection('users').doc(localId).update({
          accountStatus: 'active',
          phoneVerified: true,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
        }),
        ...(dir.status === 'pending_otp'
          ? [
              db.collection('rollNumberDirectory').doc(rollHmac).update({
                status: 'active',
                updatedAt: nowIso,
              }),
            ]
          : []),
      ]);
      profile.accountStatus = 'active';
      profile.phoneVerified = true;
    }

    // Finish custom token minting, rate-limit reset, lastLoginAt, and audit log in parallel.
    const [customToken] = await Promise.all([
      auth.createCustomToken(localId, claimsForToken),
      resetRateLimit('student_login_roll', rollHmac),
      db.collection('users').doc(localId).update({ lastLoginAt: nowIso }).catch(() => undefined),
      writeAuditLog({
        actorUid: localId,
        actorRole: profile.role,
        action: 'auth.student_login_success',
        severity: 'info',
        targetType: 'auth',
        targetId: localId,
        ip,
        userAgent: request.headers.get('user-agent'),
        requestId,
      }),
    ]);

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
