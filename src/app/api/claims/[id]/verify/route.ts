import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { verifyClaimAnswerSchema } from '@/lib/validation/schemas';
import { requireVerifiedUser } from '@/server/auth/session';
import { verifyClaimAnswerSecure } from '@/server/services/claimVerification';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const { id } = await context.params;
    await enforceRateLimit('claim_verify', `${session.uid}:${id}`, RATE_LIMIT_POLICIES.otpVerifyUser);

    const parsed = verifyClaimAnswerSchema.parse(await request.json());
    const outcome = await verifyClaimAnswerSecure({
      claimId: id,
      actorUid: session.uid,
      actorRole: session.role,
      suppliedAnswer: parsed.answer,
      ip: getClientIp(request),
      requestId,
    });

    return okResponse(outcome, { status: outcome.passed ? 200 : 400, requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
