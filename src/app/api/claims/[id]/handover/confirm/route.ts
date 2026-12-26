import { z } from 'zod';
import { confirmHandoverCode } from '@/lib/firebase/repositories';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAuth } from '@/server/auth/session';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

const confirmSchema = z.object({
  verificationCode: z.string().regex(/^\d{6}$/, 'Verification code must be 6 digits.'),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    const parsed = confirmSchema.parse(await request.json());

    const handover = await confirmHandoverCode({
      claimId: id,
      actorUid: session.uid,
      verificationCode: parsed.verificationCode,
    });

    if (handover.status === 'completed') {
      await writeAuditLog({
        actorUid: session.uid,
        actorRole: session.role,
        action: 'handover.completed',
        severity: 'info',
        targetType: 'handover',
        targetId: handover.id,
        ip: getClientIp(request),
        diffSummary: { itemId: handover.itemId, claimId: id },
        requestId,
      });
    }

    return okResponse(handover, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
