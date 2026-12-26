import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import { createItemSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireVerifiedUser } from '@/server/auth/session';
import { findDuplicateCandidates } from '@/server/services/duplicateDetection';
import { notifyAdmins } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { validateVerificationQA } from '@/server/security/verificationAnswer';
import { ITEM_CATEGORIES, type ItemCategory, type ItemKind } from '@/types';

function assertValidEventDate(dateStr: string): void {
  const parsed = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed)) {
    throw new AppError('VALIDATION_ERROR', 'Event date is invalid.', {
      details: { eventDate: ['Provide a valid YYYY-MM-DD calendar date.'] },
    });
  }
  // Allow up to +1 day for timezone variance across clients.
  const maxMs = Date.now() + 36 * 60 * 60 * 1000;
  if (parsed > maxMs) {
    throw new AppError('VALIDATION_ERROR', 'Event date cannot be in the future.', {
      details: { eventDate: ['Choose today or an earlier date.'] },
    });
  }
}

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    if (!isAdminReady()) {
      return okResponse([], { requestId, meta: { nextCursor: null } });
    }

    const url = new URL(request.url);
    const kindRaw = url.searchParams.get('kind');
    const kind: ItemKind | undefined =
      kindRaw === 'lost' || kindRaw === 'found' ? kindRaw : undefined;
    const catRaw = url.searchParams.get('category');
    const category = ITEM_CATEGORIES.includes(catRaw as ItemCategory)
      ? (catRaw as ItemCategory)
      : undefined;
    const sortRaw = url.searchParams.get('sort');
    const sort = sortRaw === 'oldest' ? 'oldest' : 'newest';

    const repo = createFirestoreItemRepository();
    const result = await repo.listPublic({
      q: url.searchParams.get('q') ?? undefined,
      kind,
      category,
      locationId: url.searchParams.get('locationId') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      sort,
      cursor: url.searchParams.get('cursor') ?? undefined,
      limit: Number(url.searchParams.get('limit') ?? 20) || 20,
    });

    const res = okResponse(result.items, {
      requestId,
      meta: { nextCursor: result.nextCursor },
    });
    res.headers.set('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=60');
    return res;
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const raw = await request.json();
    const parsed = createItemSchema.parse(raw);

    assertValidEventDate(parsed.eventDate);

    // Every FOUND item report MUST include a secure Finder-created Q&A pair.
    if (parsed.kind === 'found') {
      if (!parsed.verificationQuestion || !parsed.verificationAnswer) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Found item reports require an ownership verification question and answer.',
          {
            details: {
              verificationQuestion: ['Enter a question only the genuine owner can answer.'],
              verificationAnswer: ['Enter the expected answer (stored hashed & hidden).'],
            },
          }
        );
      }
      validateVerificationQA(parsed.verificationQuestion, parsed.verificationAnswer);
    }

    const repo = createFirestoreItemRepository(session.role);
    const existing = await repo.listPublic({
      kind: parsed.kind,
      category: parsed.category,
      limit: 50,
    });
    const duplicates = findDuplicateCandidates(
      {
        kind: parsed.kind,
        name: parsed.name,
        category: parsed.category,
        campusLocationId: parsed.campusLocationId,
        eventDate: parsed.eventDate,
      },
      existing.items
    );

    // Never auto-approve, auto-publish, or auto-reject — always saved as pending_review
    // with duplicate warnings attached strictly inside privateDetails for Admin review.
    const created = await repo.create(
      { ...parsed, duplicateWarnings: duplicates },
      session.uid
    );

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'item.submitted',
      severity: 'info',
      targetType: 'item',
      targetId: created.id,
      ip: getClientIp(request),
      diffSummary: {
        reportCode: created.reportCode,
        kind: created.kind,
        category: created.category,
        duplicateWarningsCount: duplicates.length,
        hasVerificationQuestion: Boolean(created.hasVerificationQuestion),
      },
      requestId,
    });

    await notifyAdmins({
      type: 'item_submitted_admin',
      title: `New ${created.kind} report pending review`,
      body:
        duplicates.length > 0
          ? `${created.reportCode ?? created.id}: "${created.name}" (${duplicates.length} possible duplicate warning).`
          : `${created.reportCode ?? created.id}: "${created.name}" at ${created.locationLabel}.`,
      actionUrl: '/admin',
      entityRef: { type: 'item', id: created.id },
      dedupeKey: `item_submitted:${created.id}`,
      channels: ['in_app'],
    });

    return okResponse(
      {
        item: created,
        potentialDuplicates: duplicates,
      },
      { status: 201, requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
