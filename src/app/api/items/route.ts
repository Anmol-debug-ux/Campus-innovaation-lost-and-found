import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import { createItemSchema } from '@/lib/validation/schemas';
import { requireVerifiedUser } from '@/server/auth/session';
import { findDuplicateCandidates } from '@/server/services/duplicateDetection';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { ITEM_CATEGORIES, type ItemCategory, type ItemKind } from '@/types';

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

    const created = await repo.create(parsed, session.uid);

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
