import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Server-only handover verification code hashing (never imported in client components).
 * Uses SHA-256 with a random salt stored alongside the digest as `salt:hash`,
 * compared in constant time via `timingSafeEqual`.
 */
export function hashHandoverCode(code: string, salt?: string): string {
  const normalized = code.trim().toUpperCase();
  const actualSalt = salt ?? randomBytes(16).toString('hex');
  const digest = createHash('sha256').update(`${actualSalt}:${normalized}`).digest('hex');
  return `${actualSalt}:${digest}`;
}

export function verifyHandoverCode(code: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;

  const actualHex = createHash('sha256')
    .update(`${salt}:${code.trim().toUpperCase()}`)
    .digest('hex');
  const a = Buffer.from(actualHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Generates a random 6-character unambiguous handover code (e.g., `7K4P9M`). */
export function generateHandoverCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
