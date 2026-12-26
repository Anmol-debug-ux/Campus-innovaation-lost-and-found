import { getAdminDb } from '@/lib/firebase/admin';
import { updateProfileSchema } from '@/lib/validation/schemas';
import { loadSafeUserProfile, requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    const session = await requireAuth(request);
    const profile = await loadSafeUserProfile(session.uid);
    return okResponse({ user: profile }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}

export async function PATCH(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    // .strict() schema rejects role/status/permission spoofing attempts.
    const parsed = updateProfileSchema.parse(await request.json());

    const db = getAdminDb();
    const ref = db.collection('users').doc(session.uid);
    const existing = await ref.get();
    const currentPrefs = (existing.data()?.notificationPrefs as Record<string, boolean>) ?? {};

    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (parsed.displayName !== undefined) patch.displayName = parsed.displayName;
    if (parsed.notificationPrefs !== undefined) {
      patch.notificationPrefs = { ...currentPrefs, ...parsed.notificationPrefs };
    }

    await ref.update(patch);
    const updated = await loadSafeUserProfile(session.uid);
    return okResponse({ user: updated }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
