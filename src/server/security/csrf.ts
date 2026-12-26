import { getPublicEnv, getServerEnv } from '@/config/env';
import { AppError } from './errors';

/**
 * Same-origin CSRF check for cookie-authenticated mutating API requests.
 * Requests with an explicit Bearer token are exempt (browsers do not attach them cross-site).
 */
export function enforceSameOrigin(request: Request): void {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }

  if (request.headers.get('authorization')?.startsWith('Bearer ')) {
    return;
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    // Allow non-browser server-to-server or curl calls in dev/test; reject in strict prod cookies.
    if (getServerEnv().NODE_ENV === 'production' && request.headers.get('cookie')) {
      throw new AppError('FORBIDDEN', 'Missing Origin header on cookie-authenticated request.');
    }
    return;
  }

  const allowedOrigins = new Set<string>([
    new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).origin,
  ]);

  const requestUrlOrigin = new URL(request.url).origin;
  allowedOrigins.add(requestUrlOrigin);

  if (getServerEnv().NODE_ENV !== 'production') {
    allowedOrigins.add('http://localhost:3000');
    allowedOrigins.add('http://127.0.0.1:3000');
  }

  if (!allowedOrigins.has(origin)) {
    throw new AppError('FORBIDDEN', 'Cross-origin request blocked.');
  }
}
