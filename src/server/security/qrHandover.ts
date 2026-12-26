import crypto from 'node:crypto';

export const QR_PREFIX = 'LLQR1:';
export const QR_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface GeneratedQrToken {
  rawToken: string;
  qrPayload: string;
  tokenHash: string;
  expiresAtMs: number;
  expiresAt: string;
}

/**
 * Generates a cryptographically secure 256-bit single-use handover QR token.
 * Contains zero PII and zero verification answers.
 */
export function generateHandoverQrToken(nowMs = Date.now(), ttlMs = QR_TTL_MS): GeneratedQrToken {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const qrPayload = `${QR_PREFIX}${rawToken}`;
  const tokenHash = hashHandoverQrToken(rawToken);
  const expiresAtMs = nowMs + ttlMs;
  return {
    rawToken,
    qrPayload,
    tokenHash,
    expiresAtMs,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

/**
 * Accepts either the prefixed payload (`LLQR1:<token>`) or bare raw token and returns raw token.
 */
export function extractRawQrToken(input: string): string | null {
  const trimmed = input.trim();
  const raw = trimmed.startsWith(QR_PREFIX) ? trimmed.slice(QR_PREFIX.length) : trimmed;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(raw)) {
    return null;
  }
  return raw;
}

/**
 * Hashes a raw QR token with SHA-256 so raw tokens are never stored in Firestore.
 */
export function hashHandoverQrToken(rawToken: string): string {
  return crypto.createHash('sha256').update(`handover_qr:${rawToken}`).digest('hex');
}

export interface QrTokenRecord {
  tokenHash: string;
  claimId: string;
  itemId: string;
  claimantUid: string;
  finderUid: string;
  status: 'active' | 'used' | 'revoked';
  expiresAtMs: number;
  expiresAt: string;
  createdAt: string;
  usedAt?: string | null;
  usedByUid?: string | null;
}

export type QrValidationResult =
  | { valid: true }
  | { valid: false; code: 'INVALID_FORMAT' | 'NOT_FOUND' | 'ALREADY_USED' | 'REVOKED' | 'EXPIRED' | 'WRONG_FINDER'; message: string };

/**
 * Pure server-side validator enforcing single-use, expiry, revocation, and Finder ownership.
 */
export function validateQrTokenState(
  record: QrTokenRecord | null | undefined,
  scannerUid: string,
  nowMs = Date.now()
): QrValidationResult {
  if (!record) {
    return {
      valid: false,
      code: 'NOT_FOUND',
      message: 'This QR code is invalid or unrecognized.',
    };
  }
  if (record.status === 'used') {
    return {
      valid: false,
      code: 'ALREADY_USED',
      message: 'This QR code has already been used for handover.',
    };
  }
  if (record.status === 'revoked') {
    return {
      valid: false,
      code: 'REVOKED',
      message: 'This QR code was revoked or replaced by a newer code.',
    };
  }
  if (record.expiresAtMs <= nowMs) {
    return {
      valid: false,
      code: 'EXPIRED',
      message: 'This QR code has expired. Ask the claimant to regenerate a new one.',
    };
  }
  if (record.finderUid !== scannerUid) {
    return {
      valid: false,
      code: 'WRONG_FINDER',
      message: 'Only the Finder associated with this item can complete handover using this QR.',
    };
  }
  return { valid: true };
}
