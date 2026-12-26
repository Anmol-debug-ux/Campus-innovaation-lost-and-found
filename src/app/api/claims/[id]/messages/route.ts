import { z } from 'zod';
import { isAdminRole } from '@/config/constants';
import {
  firestoreClaimRepository,
  listClaimMessages,
  postClaimMessage,
} from '@/lib/firebase/repositories';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';

const messageSchema = z.object({
  body: z.string().trim().min(1).max(1000),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const claim = await firestoreClaimRepository.getById(id);
    if (!claim) throw new AppError('NOT_FOUND', 'Claim not found.');

    const allowed =
      claim.claimantUid === session.uid ||
      claim.finderUid === session.uid ||
      isAdminRole(session.role);
    if (!allowed) throw new AppError('FORBIDDEN', 'You cannot view messages for this claim.');

    const messages = await listClaimMessages(id);
    return okResponse(messages, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    const claim = await firestoreClaimRepository.getById(id);
    if (!claim) throw new AppError('NOT_FOUND', 'Claim not found.');

    const isClaimant = claim.claimantUid === session.uid;
    const isFinder = claim.finderUid === session.uid;
    const isAdmin = isAdminRole(session.role);

    if (!isClaimant && !isFinder && !isAdmin) {
      throw new AppError('FORBIDDEN', 'You cannot send messages on this claim.');
    }

    const parsed = messageSchema.parse(await request.json());
    const allowContactInfo =
      claim.status === 'approved' ||
      claim.status === 'handover_pending' ||
      claim.status === 'completed';

    const message = await postClaimMessage({
      claimId: id,
      senderUid: session.uid,
      senderRoleLabel: isAdmin ? 'admin' : isClaimant ? 'claimant' : 'finder',
      body: parsed.body,
      allowContactInfo,
    });

    return okResponse(message, { status: 201, requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
