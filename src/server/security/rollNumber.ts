import crypto from 'node:crypto';
import { getServerEnv } from '@/config/env';
import { AppError } from './errors';

const DEV_FALLBACK_SECRET = 'lostlink-dev-only-hmac-change-in-production';

function resolveHmacSecret(explicitSecret?: string): string {
  if (explicitSecret) return explicitSecret;
  const env = getServerEnv();
  if (env.INTERNAL_HMAC_SECRET) return env.INTERNAL_HMAC_SECRET;
  if (env.NODE_ENV === 'production') {
    throw new AppError(
      'INTERNAL_ERROR',
      'Server HMAC secret is not configured.'
    );
  }
  return DEV_FALLBACK_SECRET;
}

/**
 * Normalizes a college roll number: trims, uppercases, and strips internal spaces/hyphens.
 */
export function normalizeRollNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '');
}

/**
 * Validates normalized roll number against the configurable MMMUT regex policy.
 */
export function validateRollNumber(raw: string, patternOverride?: string): string {
  const normalized = normalizeRollNumber(raw);
  const pattern = patternOverride ?? getServerEnv().STUDENT_ROLL_NUMBER_REGEX;
  const regex = new RegExp(pattern);
  if (!regex.test(normalized)) {
    throw new AppError('VALIDATION_ERROR', 'Roll number format is invalid.', {
      details: {
        rollNumber: ['Please enter a valid college roll number.'],
      },
    });
  }
  return normalized;
}

/**
 * Computes a keyed HMAC-SHA256 digest of a normalized roll number for server-only lookup keys.
 */
export function hashRollNumber(normalizedRoll: string, secretOverride?: string): string {
  const secret = resolveHmacSecret(secretOverride);
  return crypto.createHmac('sha256', secret).update(normalizedRoll).digest('hex');
}

/**
 * Hashes an IP address so raw IPs are never stored in immutable audit logs.
 */
export function hashIpAddress(ip: string, secretOverride?: string): string {
  const secret = resolveHmacSecret(secretOverride);
  return crypto.createHmac('sha256', secret).update(`ip:${ip}`).digest('hex').slice(0, 32);
}

/**
 * Masks a roll number for safe admin-list display (e.g., 2023021045 -> 2023***045).
 */
export function maskRollNumber(normalizedRoll: string): string {
  if (normalizedRoll.length <= 4) {
    return '***';
  }
  if (normalizedRoll.length <= 7) {
    return `${normalizedRoll.slice(0, 2)}***${normalizedRoll.slice(-2)}`;
  }
  return `${normalizedRoll.slice(0, 4)}***${normalizedRoll.slice(-3)}`;
}

/**
 * Masks a phone number down to its last 4 digits.
 */
export function getPhoneLast4(phoneE164: string | null | undefined): string | null {
  if (!phoneE164) return null;
  const digits = phoneE164.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

/**
 * Builds the non-routable synthetic internal email used strictly inside Firebase Auth
 * so password hashing/verification delegates 100% to Firebase Auth Identity Toolkit.
 */
export function buildSyntheticStudentEmail(rollHmac: string, domainOverride?: string): string {
  const domain = domainOverride ?? getServerEnv().STUDENT_AUTH_INTERNAL_DOMAIN;
  return `s_${rollHmac.slice(0, 24)}@${domain}`;
}
