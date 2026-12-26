import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { createAbuseReport } from '@/lib/firebase/repositories';
import { createAbuseReportSchema } from '@/lib/validation/schemas';
import { requireVerifiedUser } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    await enforceRateLimit('abuse_report_user', session.uid, RATE_LIMIT_POLICIES.abuseReportUser);

    const parsed = createAbuseReportSchema.parse(await request.json());
    const report = await createAbuseReport(parsed, session.uid);

    return okResponse(report, { status: 201, requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
