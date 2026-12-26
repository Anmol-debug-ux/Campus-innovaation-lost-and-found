import { DEFAULT_NOTIFICATION_PREFS, RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { studentRegisterRequestSchema } from '@/lib/validation/schemas';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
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
import {
  buildSyntheticStudentEmail,
  getPhoneLast4,
  hashRollNumber,
  maskRollNumber,
  validateRollNumber,
} from '@/server/security/rollNumber';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    await verifyAppCheckIfEnabled(request);
    await enforceRateLimit('student_register_ip', ip, RATE_LIMIT_POLICIES.registerIp);

    const parsed = studentRegisterRequestSchema.parse(await request.json());
    const normalizedRoll = validateRollNumber(parsed.rollNumber);
    const rollHmac = hashRollNumber(normalizedRoll);
    const rollMasked = maskRollNumber(normalizedRoll);
    const db = getAdminDb();

    const existingDir = await db.collection('rollNumberDirectory').doc(rollHmac).get();
    if (existingDir.exists) {
      throw new AppError(
        'CONFLICT',
        'A student account or pending registration already exists for this roll number.'
      );
    }

    const eligibilitySnap = await db.collection('studentEligibility').doc(rollHmac).get();
    const isPreAuthorized =
      eligibilitySnap.exists && eligibilitySnap.data()?.eligible === true;

    const now = new Date().toISOString();

    if (isPreAuthorized) {
      const internalEmail = buildSyntheticStudentEmail(rollHmac);
      const auth = getAdminAuth();
      const userRecord = await auth.createUser({
        email: internalEmail,
        password: parsed.password,
        displayName: parsed.fullName,
        emailVerified: true, // internal synthetic email; mobile OTP enforces real verification
      });

      await setVerifiedCustomClaims(userRecord.uid, {
        role: 'student',
        verified: false,
        phoneVerified: false,
      });

      const batch = db.batch();
      batch.set(db.collection('rollNumberDirectory').doc(rollHmac), {
        rollHmac,
        uid: userRecord.uid,
        internalEmail,
        status: 'pending_otp',
        createdAt: now,
        updatedAt: now,
      });
      batch.set(db.collection('users').doc(userRecord.uid), {
        uid: userRecord.uid,
        role: 'student',
        accountStatus: 'pending_otp',
        displayName: parsed.fullName,
        email: null,
        emailVerified: false,
        phoneE164: parsed.phoneE164,
        phoneLast4: getPhoneLast4(parsed.phoneE164),
        phoneVerified: false,
        studentMeta: {
          rollHmac,
          rollMasked,
          department: parsed.department,
          batchYear: parsed.batchYear,
        },
        adminMeta: null,
        notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
        fcmTokens: [],
        strikeCount: 0,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      });
      batch.update(db.collection('studentEligibility').doc(rollHmac), {
        registeredUid: userRecord.uid,
      });
      await batch.commit();

      return okResponse(
        {
          mode: 'activated_pending_otp',
          message: 'Account created. Log in to complete mobile OTP verification.',
        },
        { status: 201, requestId }
      );
    }

    // Not pre-authorized: queue for manual admin review without exposing eligibility list.
    const reqRef = db.collection('registrationRequests').doc();
    await reqRef.set({
      id: reqRef.id,
      rollHmac,
      rollNumberMasked: rollMasked,
      fullName: parsed.fullName,
      department: parsed.department,
      batchYear: parsed.batchYear,
      phoneE164: parsed.phoneE164,
      phoneLast4: getPhoneLast4(parsed.phoneE164),
      evidencePath: parsed.evidencePath ?? null,
      status: 'pending',
      reviewedByUid: null,
      reviewNote: null,
      createdAt: now,
      reviewedAt: null,
    });

    return okResponse(
      {
        mode: 'queued_for_review',
        requestId: reqRef.id,
        message: 'Registration request submitted for admin review.',
      },
      { status: 202, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
