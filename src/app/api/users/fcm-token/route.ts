import { MAX_FCM_TOKENS_PER_USER } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { fcmTokenSchema } from '@/lib/validation/schemas';
import { requireAuth } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAuth(request);
    const parsed = fcmTokenSchema.parse(await request.json());

    const db = getAdminDb();
    const ref = db.collection('users').doc(session.uid);
    const snap = await ref.get();
    const currentTokens = (snap.data()?.fcmTokens as string[] | undefined) ?? [];

    const nextTokens =
      parsed.action === 'remove'
        ? currentTokens.filter((t) => t !== parsed.token)
        : [parsed.token, ...currentTokens.filter((t) => t !== parsed.token)].slice(
            0,
            MAX_FCM_TOKENS_PER_USER
          );

    await ref.update({
      fcmTokens: nextTokens,
      updatedAt: new Date().toISOString(),
    });

    return okResponse({ count: nextTokens.length }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
