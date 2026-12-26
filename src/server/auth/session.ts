import 'server-only';
import { cache } from 'react';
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

const SESSION_CACHE_TTL_MS = 20_000;
const SESSION_CACHE_MAX = 500;

interface CachedUserStatus {
  accountStatus: string | null;
  profileRaw: Record<string, unknown> | null;
  expiresAtMs: number;
}

const userStatusCache = new Map<string, CachedUserStatus>();

function readCachedUserStatus(uid: string): CachedUserStatus | null {
  const entry = userStatusCache.get(uid);
  if (!entry) return null;
  if (entry.expiresAtMs <= Date.now()) {
    userStatusCache.delete(uid);
    return null;
  }
  return entry;
}

function writeCachedUserStatus(
  uid: string,
  accountStatus: string | null,
  profileRaw: Record<string, unknown> | null
): void {
  if (userStatusCache.size >= SESSION_CACHE_MAX) {
    const oldestKey = userStatusCache.keys().next().value;
    if (oldestKey) userStatusCache.delete(oldestKey);
  }
  userStatusCache.set(uid, {
    accountStatus,
    profileRaw,
    expiresAtMs: Date.now() + SESSION_CACHE_TTL_MS,
  });
}

/**
 * Evicts a user's cached revocation/status snapshot immediately on logout-all,
 * disable/delete, password reset, or Admin privilege changes.
 */
export function invalidateSessionCache(uid: string): void {
  userStatusCache.delete(uid);
}

async function resolveSessionFromToken(
  token: string,
  kind: 'cookie' | 'bearer'
): Promise<VerifiedSession | null> {
  const auth = getAdminAuth();
  let decoded: Record<string, unknown> | null = null;
  try {
    // Fast local RS256 signature + expiry verification (<1ms).
    decoded = (
      kind === 'bearer'
        ? await auth.verifyIdToken(token, false)
        : await auth.verifySessionCookie(token, false)
    ) as unknown as Record<string, unknown>;
  } catch {
    return null;
  }

  if (!decoded || !decoded.uid) return null;
  const session = mapDecodedClaims(decoded);

  const cached = readCachedUserStatus(session.uid);
  if (cached) {
    if (cached.accountStatus === 'disabled' || cached.accountStatus === 'deleted') {
      throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
    }
    return session;
  }

  // Cache miss (>20s or cold start): verify remote revocation and account status in parallel.
  let userSnap: FirebaseFirestore.DocumentSnapshot;
  try {
    const [, snap] = await Promise.all([
      kind === 'bearer'
        ? auth.verifyIdToken(token, true)
        : auth.verifySessionCookie(token, true),
      getAdminDb().collection('users').doc(session.uid).get(),
    ]);
    userSnap = snap;
  } catch {
    return null;
  }

  const profileRaw = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null;
  const status = typeof profileRaw?.accountStatus === 'string' ? profileRaw.accountStatus : null;
  writeCachedUserStatus(session.uid, status, profileRaw);

  if (status === 'disabled' || status === 'deleted') {
    throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled.');
  }
  return session;
}

const getCookieSessionCached = cache(async (): Promise<VerifiedSession | null> => {
  const env = getServerEnv();
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(env.SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) return null;
  return resolveSessionFromToken(sessionCookie, 'cookie');
});

/**
 * Verifies the caller via HTTP-only session cookie or Bearer Firebase ID token.
 * Checks revocation and ensures the user document is not disabled/deleted, with a
 * short 20s per-uid cache invalidated immediately on account/session changes.
 */
export async function getOptionalSession(request?: Request): Promise<VerifiedSession | null> {
  if (request) {
    const header = request.headers.get('authorization');
    if (header?.startsWith('Bearer ')) {
      const bearerToken = header.slice('Bearer '.length).trim();
      return resolveSessionFromToken(bearerToken, 'bearer');
    }
    const env = getServerEnv();
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(env.SESSION_COOKIE_NAME)?.value;
    if (!sessionCookie) return null;
    return resolveSessionFromToken(sessionCookie, 'cookie');
  }
  return getCookieSessionCached();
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

export const loadSafeUserProfile = cache(async (uid: string): Promise<UserProfile | null> => {
  const cached = readCachedUserStatus(uid);
  let data: Record<string, unknown> | null = cached?.profileRaw ?? null;
  if (!data) {
    const snap = await getAdminDb().collection('users').doc(uid).get();
    if (!snap.exists) return null;
    data = snap.data() as Record<string, unknown>;
    const status = typeof data.accountStatus === 'string' ? data.accountStatus : null;
    writeCachedUserStatus(uid, status, data);
  }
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
});
