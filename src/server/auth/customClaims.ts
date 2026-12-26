import 'server-only';
import { getAdminAuth } from '@/lib/firebase/admin';
import { AppError } from '@/server/security/errors';
import type { AdminPermission, CustomClaims, UserRole } from '@/types';

const MAX_CLAIMS_BYTES = 950;

/**
 * Assigns server-verified Custom Claims to a Firebase Auth user.
 * Never accept role/permission values directly from client request bodies.
 */
export async function setVerifiedCustomClaims(
  uid: string,
  claims: CustomClaims,
  options?: { revokeSessions?: boolean }
): Promise<void> {
  const payload: CustomClaims = {
    role: claims.role,
    verified: Boolean(claims.verified),
    phoneVerified: Boolean(claims.phoneVerified),
    ...(claims.permissions && claims.permissions.length > 0
      ? { permissions: Array.from(new Set(claims.permissions)) }
      : {}),
  };

  if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_CLAIMS_BYTES) {
    throw new AppError('BAD_REQUEST', 'Custom claims payload exceeds Firebase size limit.');
  }

  const auth = getAdminAuth();
  await auth.setCustomUserClaims(uid, payload);

  if (options?.revokeSessions) {
    await auth.revokeRefreshTokens(uid);
  }
}

export function hasAdminPermission(
  claims: CustomClaims | null | undefined,
  required: AdminPermission
): boolean {
  if (!claims) return false;
  if (claims.role === 'super_admin') return true;
  if (claims.role !== 'admin') return false;
  return Boolean(claims.permissions?.includes(required));
}

export function normalizeClaimRole(raw: unknown): UserRole {
  if (
    raw === 'visitor' ||
    raw === 'student' ||
    raw === 'admin' ||
    raw === 'super_admin'
  ) {
    return raw;
  }
  return 'visitor';
}
