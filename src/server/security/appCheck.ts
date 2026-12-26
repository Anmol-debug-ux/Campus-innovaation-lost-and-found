import { getPublicEnv, getServerEnv } from '@/config/env';
import { getAdminAppCheck, isAdminReady } from '@/lib/firebase/admin';
import { AppError } from './errors';

/**
 * Verifies the X-Firebase-AppCheck header when App Check is configured.
 * In local dev without a site key configured, verification is skipped cleanly.
 */
export async function verifyAppCheckIfEnabled(request: Request): Promise<void> {
  const publicEnv = getPublicEnv();
  const serverEnv = getServerEnv();

  const shouldEnforce = Boolean(publicEnv.NEXT_PUBLIC_APP_CHECK_SITE_KEY) && isAdminReady();
  if (!shouldEnforce) {
    return;
  }

  const token = request.headers.get('x-firebase-appcheck');
  if (!token) {
    if (serverEnv.NODE_ENV === 'production') {
      throw new AppError('FORBIDDEN', 'App Check verification token is missing.');
    }
    return;
  }

  try {
    await getAdminAppCheck().verifyToken(token);
  } catch {
    throw new AppError('FORBIDDEN', 'App Check verification failed.');
  }
}
