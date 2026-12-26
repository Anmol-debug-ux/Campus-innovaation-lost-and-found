import 'server-only';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getServerEnv } from '@/config/env';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { AppError } from '@/server/security/errors';
import { hasAdminPermission, normalizeClaimRole } from './customClaims';
import type { AdminPermission, CustomClaims, UserProfile, UserRole } from '@/types';

export interface VerifiedSession {
  uid: string;
  role: UserRole;
  claims: CustomClaims;
  email: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
}

interface IdentityToolkitSignInResponse {
  idToken?: string;
  localId?: string;
  error?: { message?: string };
}

/**
 * Verifies a password strictly against Firebase Auth Identity Toolkit REST API.
 * Passwords are NEVER stored or hashed inside Firestore.
 */
export async function verifyPasswordViaIdentityToolkit(
  email: string,
  password: string
): Promise<{ idToken: string; localId: string }> {
  const env = getServerEnv();
  const webApiKey = env.FIREBASE_WEB_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!webApiKey) {
    throw new AppError(
      'INTERNAL_ERROR',
      'FIREBASE_WEB_API_KEY is required for server-side password verification.',
      { status: 503 }
    );
  }

  const endpoint = env.ENABLE_EMULATORS
    ? `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(webApiKey)}`
    : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(webApiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      returnSecureToken: true,
    }),
    cache: 'no-store',
  });

  const payload = (await res.json()) as IdentityToolkitSignInResponse;
  if (!res.ok || !payload.idToken || !payload.localId) {
    throw new AppError('INVALID_CREDENTIALS', 'Invalid roll number or password.');
  }

  return { idToken: payload.idToken, localId: payload.localId };
}

export async function createSessionCookieValue(idToken: string): Promise<string> {
  const env = getServerEnv();
  return getAdminAuth().createSessionCookie(idToken, {
    expiresIn: env.SESSION_COOKIE_MAX_AGE_MS,
  });
}

export function attachSessionCookie(response: NextResponse, cookieValue: string): void {
  const env = getServerEnv();
  response.cookies.set({
    name: env.SESSION_COOKIE_NAME,
    value: cookieValue,
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(env.SESSION_COOKIE_MAX_AGE_MS / 1000),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  const env = getServerEnv();
  response.cookies.set({
    name: env.SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

function mapDecodedClaims(decoded: Record<string, unknown>): VerifiedSession {
  const role = normalizeClaimRole(decoded.role);
  const emailVerified = Boolean(decoded.email_verified);
  const phoneVerified = Boolean(decoded.phoneVerified);
  const permissions = Array.isArray(decoded.permissions)
    ? (decoded.permissions as AdminPermission[])
    : undefined;

  return {
    uid: String(decoded.uid ?? ''),
    role,
    claims: {
      role,
      verified: Boolean(decoded.verified || emailVerified || phoneVerified),
      phoneVerified,
      permissions,
    },
    email: typeof decoded.email === 'string' ? decoded.email : null,
    emailVerified,
    phoneVerified,
  };
}

/**
 * Verifies the caller via HTTP-only session cookie or Bearer Firebase ID token.
 * Checks revocation and ensures the user document is not disabled/deleted.
 */
export async function getOptionalSession(request?: Request): Promise<VerifiedSession | null> {
  const env = getServerEnv();
  const auth = getAdminAuth();

  let bearerToken: string | null = null;
  if (request) {
    const header = request.headers.get('authorization');
    if (header?.startsWith('Bearer ')) {
      bearerToken = header.slice('Bearer '.length).trim();
    }
  }

  let decoded: Record<string, unknown> | null = null;
  try {
    if (bearerToken) {
      decoded = (await auth.verifyIdToken(bearerToken, true)) as unknown as Record<string, unknown>;
    } else {
      const cookieStore = await cookies();
      const sessionCookie = cookieStore.get(env.SESSION_COOKIE_NAME)?.value;
      if (!sessionCookie) return null;
      decoded = (await auth.verifySessionCookie(sessionCookie, true)) as unknown as Record<string, unknown>;
    }
  } catch {
    return null;
  }

  if (!decoded || !decoded.uid) return null;

  const session = mapDecodedClaims(decoded);
  const userSnap = await getAdminDb().collection('users').doc(session.uid).get();
  if (userSnap.exists) {
    const status = userSnap.data()?.accountStatus;
    if (status === 'disabled' || status === 'deleted') {
      throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
    }
  }
  return session;
}

export async function requireAuth(request?: Request): Promise<VerifiedSession> {
  const session = await getOptionalSession(request);
  if (!session) {
    throw new AppError('UNAUTHENTICATED', 'Authentication required.');
  }
  return session;
}

export async function requireVerifiedUser(request?: Request): Promise<VerifiedSession> {
  const session = await requireAuth(request);
  if (session.role === 'admin' || session.role === 'super_admin') {
    return session;
  }
  if (session.role === 'visitor' && !session.emailVerified) {
    throw new AppError(
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before continuing.'
    );
  }
  if (session.role === 'student' && !session.phoneVerified) {
    throw new AppError(
      'OTP_REQUIRED',
      'Mobile OTP verification is required before continuing.'
    );
  }
  return session;
}

export async function requireRole(
  allowedRoles: readonly UserRole[],
  request?: Request
): Promise<VerifiedSession> {
  const session = await requireAuth(request);
  if (!allowedRoles.includes(session.role)) {
    throw new AppError('FORBIDDEN', 'You do not have permission for this action.');
  }
  return session;
}

export async function requireAdminPermission(
  permission: AdminPermission,
  request?: Request
): Promise<VerifiedSession> {
  const session = await requireRole(['admin', 'super_admin'], request);
  if (!hasAdminPermission(session.claims, permission)) {
    throw new AppError(
      'FORBIDDEN',
      `Missing required admin permission: ${permission}.`
    );
  }
  return session;
}

export async function loadSafeUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getAdminDb().collection('users').doc(uid).get();
  if (!snap.exists) return null;
  const data = snap.data() as Record<string, unknown>;
  const studentMetaRaw = data.studentMeta as
    | { rollMasked?: string; department?: string; batchYear?: number }
    | null
    | undefined;

  return {
    uid: String(data.uid ?? uid),
    role: normalizeClaimRole(data.role),
    accountStatus: (data.accountStatus as UserProfile['accountStatus']) ?? 'active',
    displayName: String(data.displayName ?? 'LostLink User'),
    email: typeof data.email === 'string' ? data.email : null,
    emailVerified: Boolean(data.emailVerified),
    phoneLast4: typeof data.phoneLast4 === 'string' ? data.phoneLast4 : null,
    phoneVerified: Boolean(data.phoneVerified),
    studentMeta: studentMetaRaw
      ? {
          rollMasked: String(studentMetaRaw.rollMasked ?? '***'),
          department: String(studentMetaRaw.department ?? ''),
          batchYear: Number(studentMetaRaw.batchYear ?? 0),
        }
      : null,
    adminMeta: (data.adminMeta as UserProfile['adminMeta']) ?? null,
    notificationPrefs: (data.notificationPrefs as UserProfile['notificationPrefs']) ?? {
      inApp: true,
      push: false,
      email: true,
      matches: true,
      claims: true,
    },
    createdAt: String(data.createdAt ?? new Date().toISOString()),
    updatedAt: String(data.updatedAt ?? new Date().toISOString()),
    lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : null,
  };
}
