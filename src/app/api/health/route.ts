import { APP_VERSION } from '@/config/constants';
import { isFirebaseAdminConfigured, isFirebaseClientConfigured } from '@/config/env';
import { okResponse } from '@/server/security/apiResponse';

export async function GET() {
  return okResponse({
    status: 'ok',
    version: APP_VERSION,
    timestamp: new Date().toISOString(),
    firebaseConfigured: {
      client: isFirebaseClientConfigured(),
      admin: isFirebaseAdminConfigured(),
    },
  });
}
