import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_PREFIXES = ['/dashboard', '/admin', '/superadmin'];

/**
 * Optimistic edge guard: checks presence of session cookie for protected UX routes
 * and adds security headers. Real authorization (custom claims + account status +
 * revocation) is ALWAYS re-verified inside Server Components and API Route Handlers.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const cookieName = process.env.SESSION_COOKIE_NAME || 'lostlink_session';
  const hasSessionCookie = Boolean(request.cookies.get(cookieName)?.value);

  if (
    PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)) &&
    !hasSessionCookie
  ) {
    const loginRole = pathname.startsWith('/superadmin')
      ? 'superadmin'
      : pathname.startsWith('/admin')
        ? 'admin'
        : 'student';
    const redirectUrl = new URL(`/login/${loginRole}`, request.url);
    redirectUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(redirectUrl);
  }

  const response = NextResponse.next();
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return response;
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*', '/superadmin/:path*'],
};
