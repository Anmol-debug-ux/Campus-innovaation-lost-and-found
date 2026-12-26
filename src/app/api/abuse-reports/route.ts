import { FieldValue } from 'firebase-admin/firestore';
import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { createAbuseReport } from '@/lib/firebase/repositories';
import { createAbuseReportSchema } from '@/lib/validation/schemas';
import { requireVerifiedUser } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';

const AUTO_FLAG_THRESHOLD = 3;

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    await enforceRateLimit('abuse_report_user', session.uid, RATE_LIMIT_POLICIES.abuseReportUser);

    const parsed = createAbuseReportSchema.parse(await request.json());
    const report = await createAbuseReport(parsed, session.uid);

    // Track abuse report count and auto-flag suspicious items at >= 3 reports.
    if (parsed.targetType === 'item') {
      const db = getAdminDb();
      const privRef = db.collection('itemsPrivate').doc(parsed.targetId);
      const privSnap = await privRef.get();
      if (privSnap.exists) {
        const nextCount = Number(privSnap.data()?.abuseReportCount ?? 0) + 1;
        await privRef.update({ abuseReportCount: FieldValue.increment(1) });
        if (nextCount >= AUTO_FLAG_THRESHOLD) {
          await db.collection('itemsPublic').doc(parsed.targetId).update({
            status: 'flagged',
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    return okResponse(report, { status: 201, requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
