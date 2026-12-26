import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminAuth } from '@/lib/firebase/admin';
import { recoveryConfirmSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { consumeRecoveryToken } from '@/server/auth/otp';
import { invalidateSessionCache } from '@/server/auth/session';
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
    await enforceRateLimit('recovery_confirm_ip', ip, RATE_LIMIT_POLICIES.recoveryConfirmIp);

    const parsed = recoveryConfirmSchema.parse(await request.json());
    const uid = await consumeRecoveryToken(parsed.recoveryToken);

    const auth = getAdminAuth();
    await auth.updateUser(uid, { password: parsed.newPassword });
    await auth.revokeRefreshTokens(uid);
    invalidateSessionCache(uid);

    await writeAuditLog({
      actorUid: uid,
      actorRole: 'system',
      action: 'auth.password_reset',
      severity: 'warning',
      targetType: 'auth',
      targetId: uid,
      ip,
      userAgent: request.headers.get('user-agent'),
      requestId,
    });

    return okResponse(
      { message: 'Password updated and existing sessions revoked. Please log in again.' },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
