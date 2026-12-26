import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { recoveryRequestSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { createOtpChallenge } from '@/server/auth/otp';
import { notifyAdmins } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';
import { hashRollNumber, normalizeRollNumber } from '@/server/security/rollNumber';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);

  try {
    enforceSameOrigin(request);
    await enforceRateLimit('recovery_req_ip', ip, RATE_LIMIT_POLICIES.recoveryRequestIp);

    const parsed = recoveryRequestSchema.parse(await request.json());

    if (isAdminReady() && parsed.accountType === 'student') {
      const normalized = normalizeRollNumber(parsed.identifier);
      const rollHmac = hashRollNumber(normalized);
      const db = getAdminDb();
      const dirSnap = await db.collection('rollNumberDirectory').doc(rollHmac).get();
      if (dirSnap.exists) {
        const uid = dirSnap.data()?.uid as string;
        const userSnap = await db.collection('users').doc(uid).get();
        const phoneE164 = (userSnap.data()?.phoneE164 as string | null) ?? null;
        await createOtpChallenge({
          uid,
          purpose: 'account_recovery',
          phoneE164,
        });
        const rollMasked = String(
          (userSnap.data()?.studentMeta as { rollMasked?: string } | undefined)?.rollMasked ?? 'student'
        );
        const hourBucket = new Date().toISOString().slice(0, 13);
        await notifyAdmins({
          type: 'security_alert',
          title: 'Student password reset requested',
          body: `Student account (${rollMasked}) requested password recovery. Verify identity and issue a 15-min reset token from Members & Users.`,
          actionUrl: '/admin',
          entityRef: { type: 'account', id: uid },
          dedupeKey: `pwd_recovery:${uid}:${hourBucket}`,
          channels: ['in_app'],
        }).catch(() => 0);
      }
    }

    await writeAuditLog({
      actorUid: null,
      actorRole: 'anonymous',
      action: 'auth.recovery_requested',
      severity: 'info',
      targetType: 'auth',
      ip,
      userAgent: request.headers.get('user-agent'),
      diffSummary: { accountType: parsed.accountType },
      requestId,
    });

    // Always return generic 200 to prevent account enumeration.
    return okResponse(
      {
        message:
          'If an eligible account matches the provided identifier, recovery instructions have been initiated.',
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
