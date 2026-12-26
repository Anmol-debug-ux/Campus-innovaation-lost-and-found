import { DEFAULT_NOTIFICATION_PREFS } from '@/config/constants';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { adminCreateStudentSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { setVerifiedCustomClaims } from '@/server/auth/customClaims';
import { requireAdminPermission } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import {
  buildSyntheticStudentEmail,
  getPhoneLast4,
  hashRollNumber,
  maskRollNumber,
  validateRollNumber,
} from '@/server/security/rollNumber';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('users:manage_students', request);
    const parsed = adminCreateStudentSchema.parse(await request.json());

    const normalizedRoll = validateRollNumber(parsed.rollNumber);
    const rollHmac = hashRollNumber(normalizedRoll);
    const rollMasked = maskRollNumber(normalizedRoll);
    const db = getAdminDb();
    const now = new Date().toISOString();

    const eligibilityRef = db.collection('studentEligibility').doc(rollHmac);
    const existingElig = await eligibilityRef.get();
    if (existingElig.exists && existingElig.data()?.registeredUid) {
      throw new AppError('CONFLICT', 'Student account already registered for this roll number.');
    }

    let createdUid: string | null = null;
    // Mobile OTP verification removed: student accounts created by Admin/Super Admin are immediately active.
    const verifiedOnCreate = true;
    const initialStatus = 'active';

    if (parsed.temporaryPassword) {
      const internalEmail = buildSyntheticStudentEmail(rollHmac);
      const userRecord = await getAdminAuth()
        .createUser({
          email: internalEmail,
          password: parsed.temporaryPassword,
          displayName: parsed.fullName,
          emailVerified: true,
        })
        .catch((authErr) => {
          const code = (authErr as { code?: string })?.code;
          if (code === 'auth/email-already-exists') {
            throw new AppError('CONFLICT', 'A student account already exists for this roll number.');
          }
          if (code === 'auth/invalid-password') {
            throw new AppError('VALIDATION_ERROR', 'Password does not meet security requirements.');
          }
          throw authErr;
        });
      createdUid = userRecord.uid;

      await setVerifiedCustomClaims(createdUid, {
        role: 'student',
        verified: verifiedOnCreate,
        phoneVerified: verifiedOnCreate,
      });

      const batch = db.batch();
      batch.set(db.collection('rollNumberDirectory').doc(rollHmac), {
        rollHmac,
        uid: createdUid,
        internalEmail,
        status: initialStatus,
        createdAt: now,
        updatedAt: now,
      });
      batch.set(db.collection('users').doc(createdUid), {
        uid: createdUid,
        role: 'student',
        accountStatus: initialStatus,
        displayName: parsed.fullName,
        email: null,
        emailVerified: false,
        phoneE164: parsed.phoneE164 ?? null,
        phoneLast4: getPhoneLast4(parsed.phoneE164),
        phoneVerified: verifiedOnCreate,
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
      batch.set(eligibilityRef, {
        rollHmac,
        rollNumberMasked: rollMasked,
        department: parsed.department,
        batchYear: parsed.batchYear,
        eligible: true,
        registeredUid: createdUid,
        phoneLast4: getPhoneLast4(parsed.phoneE164),
        addedByUid: session.uid,
        createdAt: now,
      });
      await batch.commit();
    } else {
      await eligibilityRef.set({
        rollHmac,
        rollNumberMasked: rollMasked,
        department: parsed.department,
        batchYear: parsed.batchYear,
        eligible: true,
        registeredUid: null,
        phoneLast4: getPhoneLast4(parsed.phoneE164),
        addedByUid: session.uid,
        createdAt: now,
      });
    }

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'user.student_created',
      severity: 'info',
      targetType: 'user',
      targetId: createdUid ?? rollHmac.slice(0, 16),
      ip: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
      diffSummary: {
        rollMasked,
        department: parsed.department,
        batchYear: parsed.batchYear,
        accountProvisioned: Boolean(createdUid),
      },
      requestId,
    });

    return okResponse(
      {
        uid: createdUid,
        rollMasked,
        eligible: true,
        accountProvisioned: Boolean(createdUid),
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
