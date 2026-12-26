import { z } from 'zod';
import { isAdminRole } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import { writeAuditLog } from '@/server/audit/logger';
import { getOptionalSession, requireAuth } from '@/server/auth/session';
import { errorResponse, getClientIp, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { ITEM_CATEGORIES, PUBLIC_VISIBLE_STATUSES, type ItemDetailResponse } from '@/types';

const patchItemSchema = z
  .object({
    name: z.string().trim().min(3).max(100).optional(),
    category: z.enum(ITEM_CATEGORIES).optional(),
    publicDescription: z.string().trim().min(10).max(1000).optional(),
    campusLocationId: z.string().trim().min(2).max(64).optional(),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    condition: z.enum(['new', 'good', 'fair', 'damaged']).nullable().optional(),
    identifyingDetails: z.string().trim().min(5).max(1000).optional(),
    custodyType: z
      .enum(['with_finder', 'department_office', 'security_desk', 'lost_found_office'])
      .nullable()
      .optional(),
    custodyLocationNote: z.string().trim().max(250).nullable().optional(),
  })
  .strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    const { id } = await context.params;
    const repo = createFirestoreItemRepository();
    const item = await repo.getPublicById(id);
    if (!item) {
      throw new AppError('NOT_FOUND', 'Item report not found.');
    }

    const session = await getOptionalSession(request).catch(() => null);
    const priv = await repo.getPrivateById(id);
    const isOwner = Boolean(session && priv && priv.reporterUid === session.uid);
    const isAdmin = Boolean(session && isAdminRole(session.role));

    if (!PUBLIC_VISIBLE_STATUSES.includes(item.status) && !isOwner && !isAdmin) {
      throw new AppError('NOT_FOUND', 'Item report not found.');
    }

    const payload: ItemDetailResponse = {
      item,
      isOwner,
      ...(isOwner || isAdmin ? { privateDetails: priv ?? undefined } : {}),
    };

    return okResponse(payload, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    const repo = createFirestoreItemRepository(session.role);
    const priv = await repo.getPrivateById(id);
    if (!priv) throw new AppError('NOT_FOUND', 'Item report not found.');

    if (priv.reporterUid !== session.uid && !isAdminRole(session.role)) {
      throw new AppError('FORBIDDEN', 'You cannot modify this item report.');
    }

    const parsed = patchItemSchema.parse(await request.json());
    const pub = await repo.getPublicById(id);
    const updated = await repo.update(id, parsed);

    const isMaterialEdit = Boolean(
      parsed.name !== undefined ||
        parsed.category !== undefined ||
        parsed.publicDescription !== undefined ||
        parsed.campusLocationId !== undefined
    );
    if (
      !isAdminRole(session.role) &&
      isMaterialEdit &&
      pub &&
      (pub.status === 'approved' || pub.status === 'matched')
    ) {
      await getAdminDb().collection('itemsPublic').doc(id).update({
        status: 'pending_review',
        updatedAt: new Date().toISOString(),
      });
      updated.status = 'pending_review';
    }

    return okResponse({ item: updated }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const { id } = await context.params;
    const repo = createFirestoreItemRepository(session.role);
    const [pub, priv] = await Promise.all([repo.getPublicById(id), repo.getPrivateById(id)]);
    if (!pub || !priv) throw new AppError('NOT_FOUND', 'Item report not found.');

    const admin = isAdminRole(session.role);
    if (priv.reporterUid !== session.uid && !admin) {
      throw new AppError('FORBIDDEN', 'You cannot archive this item report.');
    }
    if (!admin && (pub.status === 'claimed' || pub.status === 'returned')) {
      throw new AppError('CONFLICT', 'Claimed or returned items cannot be withdrawn.');
    }

    await getAdminDb().collection('itemsPublic').doc(id).update({
      status: 'archived',
      updatedAt: new Date().toISOString(),
    });

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'item.archived',
      severity: 'info',
      targetType: 'item',
      targetId: id,
      ip: getClientIp(request),
      requestId,
    });

    return okResponse({ id, status: 'archived' }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
