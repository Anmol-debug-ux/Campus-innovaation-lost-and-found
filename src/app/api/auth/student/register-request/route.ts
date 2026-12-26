import { DEFAULT_NOTIFICATION_PREFS, RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { studentRegisterRequestSchema } from '@/lib/validation/schemas';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import { notifyAdmins } from '@/server/services/notifications';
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

    const [existingDir, eligibilitySnap] = await Promise.all([
      db.collection('rollNumberDirectory').doc(rollHmac).get(),
      db.collection('studentEligibility').doc(rollHmac).get(),
    ]);

    if (existingDir.exists) {
      const existingStatus = String(existingDir.data()?.status ?? '');
      if (existingStatus === 'pending_approval') {
        throw new AppError(
          'CONFLICT',
          'Your registration request is already pending Admin approval. You will be able to log in once approved.'
        );
      }
      throw new AppError(
        'CONFLICT',
        'A student account already exists for this roll number. Please log in or use Forgot Password.'
      );
    }

    const isPreAuthorized =
      eligibilitySnap.exists && eligibilitySnap.data()?.eligible === true;

    const now = new Date().toISOString();
    const internalEmail = buildSyntheticStudentEmail(rollHmac);
    const auth = getAdminAuth();

    // Always store the password securely in Firebase Auth (scrypt) right at signup —
    // NEVER store plaintext passwords in Firestore and NEVER discard the user's password!
    let userRecord;
    try {
      userRecord = await auth.createUser({
        email: internalEmail,
        password: parsed.password,
        displayName: parsed.fullName,
        emailVerified: true, // internal synthetic email; roll-number eligibility governs activation
        disabled: !isPreAuthorized,
      });
    } catch (authErr) {
      const code = (authErr as { code?: string })?.code;
      if (code === 'auth/email-already-exists') {
        throw new AppError(
          'CONFLICT',
          'A student account already exists for this roll number. Please log in or use Forgot Password.'
        );
      }
      if (code === 'auth/invalid-password') {
        throw new AppError(
          'VALIDATION_ERROR',
          'Password does not meet security requirements.'
        );
      }
      throw authErr;
    }

    if (isPreAuthorized) {
      await setVerifiedCustomClaims(userRecord.uid, {
        role: 'student',
        verified: true,
        phoneVerified: true,
      });

      const batch = db.batch();
      batch.set(db.collection('rollNumberDirectory').doc(rollHmac), {
        rollHmac,
        uid: userRecord.uid,
        internalEmail,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      batch.set(db.collection('users').doc(userRecord.uid), {
        uid: userRecord.uid,
        role: 'student',
        accountStatus: 'active',
        displayName: parsed.fullName,
        email: null,
        emailVerified: false,
        phoneE164: parsed.phoneE164,
        phoneLast4: getPhoneLast4(parsed.phoneE164),
        phoneVerified: true,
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
          mode: 'activated',
          message: 'Account created and activated! You can log in immediately with your roll number and password.',
        },
        { status: 201, requestId }
      );
    }

    // Not pre-authorized: account stays disabled until Admin approves, preserving the
    // user's Firebase-Auth-hashed password so login works instantly upon approval!
    await setVerifiedCustomClaims(userRecord.uid, {
      role: 'student',
      verified: false,
      phoneVerified: false,
    });

    const existingPendingSnap = await db
      .collection('registrationRequests')
      .where('rollHmac', '==', rollHmac)
      .limit(10)
      .get();
    if (existingPendingSnap.docs.some((d) => d.data().status === 'pending')) {
      await auth.deleteUser(userRecord.uid).catch(() => undefined);
      throw new AppError(
        'CONFLICT',
        'A pending registration request already exists for this roll number.'
      );
    }

    const reqRef = db.collection('registrationRequests').doc();
    const batch = db.batch();
    batch.set(db.collection('rollNumberDirectory').doc(rollHmac), {
      rollHmac,
      uid: userRecord.uid,
      internalEmail,
      status: 'pending_approval',
      createdAt: now,
      updatedAt: now,
    });
    batch.set(db.collection('users').doc(userRecord.uid), {
      uid: userRecord.uid,
      role: 'student',
      accountStatus: 'pending_verification',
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
    batch.set(reqRef, {
      id: reqRef.id,
      uid: userRecord.uid,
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
    await batch.commit();

    await notifyAdmins({
      type: 'registration_reviewed',
      title: 'New student registration request',
      body: `${parsed.fullName} (${rollMasked}, ${parsed.department}) is waiting for approval.`,
      actionUrl: '/admin',
      entityRef: { type: 'registration', id: reqRef.id },
      dedupeKey: `reg_req:${reqRef.id}`,
      channels: ['in_app'],
    }).catch(() => 0);

    return okResponse(
      {
        mode: 'queued_for_review',
        requestId: reqRef.id,
        message:
          'Registration submitted! Your password is saved securely — once an Admin approves your request, log in directly with your roll number and password.',
      },
      { status: 202, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
