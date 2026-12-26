import { z } from 'zod';
import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import { requireVerifiedUser } from '@/server/auth/session';
import { findDuplicateCandidates } from '@/server/services/duplicateDetection';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { ITEM_CATEGORIES } from '@/types';

const duplicateSchema = z.object({
  kind: z.enum(['lost', 'found']),
  name: z.string().trim().min(2).max(100),
  category: z.enum(ITEM_CATEGORIES),
  campusLocationId: z.string().trim().min(1).max(64),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    await requireVerifiedUser(request);
    if (!isAdminReady()) {
      return okResponse({ candidates: [] }, { requestId });
    }
    const parsed = duplicateSchema.parse(await request.json());
    const repo = createFirestoreItemRepository();
    const pool = await repo.listPublic({
      kind: parsed.kind,
      category: parsed.category,
      limit: 50,
    });
    const candidates = findDuplicateCandidates(parsed, pool.items);
    return okResponse({ candidates }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
