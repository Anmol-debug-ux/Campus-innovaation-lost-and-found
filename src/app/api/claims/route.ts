import {
  firestoreClaimRepository,
  listRedactedClaimsForFinder,
} from '@/lib/firebase/repositories';
import { createClaimSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAuth, requireVerifiedUser } from '@/server/auth/session';
import { sendNotification } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const [submitted, incoming] = await Promise.all([
      firestoreClaimRepository.listByClaimant(session.uid),
      listRedactedClaimsForFinder(session.uid),
    ]);

    return okResponse(
      {
        submitted: submitted.items,
        incomingRedacted: incoming,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const parsed = createClaimSchema.parse(await request.json());

    const claim = await firestoreClaimRepository.create(parsed, session.uid);

    if (claim.status === 'flagged') {
      await writeAuditLog({
        actorUid: session.uid,
        actorRole: session.role,
        action: 'claim.flagged_suspicious',
        severity: 'warning',
        targetType: 'claim',
        targetId: claim.id,
        ip: getClientIp(request),
        diffSummary: {
          suspicionScore: claim.suspicionScore,
          signals: claim.suspicionSignals.map((s) => s.code),
        },
        requestId,
      });
    }

    await sendNotification({
      recipientUid: claim.finderUid,
      type: 'claim_received',
      title: 'Ownership claim received',
      body: 'Someone submitted a claim for an item you reported. An admin will review private proof first.',
      actionUrl: '/claims',
      entityRef: { type: 'claim', id: claim.id },
    });

    return okResponse(claim, { status: 201, requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
