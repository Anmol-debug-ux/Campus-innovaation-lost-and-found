import crypto from 'node:crypto';
import { getServerEnv } from '@/config/env';
import { AppError } from './errors';

export const MAX_VERIFICATION_ATTEMPTS = 3;
export const VERIFICATION_LOCK_MS = 30 * 60 * 1000; // 30 minutes
export const VERIFICATION_QUESTION_MIN = 8;
export const VERIFICATION_QUESTION_MAX = 200;
export const VERIFICATION_ANSWER_MIN = 2;
export const VERIFICATION_ANSWER_MAX = 100;

const DEV_FALLBACK_PEPPER = 'lostlink-dev-only-qa-pepper-change-in-production';

function resolvePepper(explicitPepper?: string): string {
  if (explicitPepper) return explicitPepper;
  const env = getServerEnv();
  const pepper = env.OTP_HASH_PEPPER || env.INTERNAL_HMAC_SECRET;
  if (pepper) return pepper;
  if (env.NODE_ENV === 'production') {
    throw new AppError('INTERNAL_ERROR', 'Server verification pepper is not configured.');
  }
  return DEV_FALLBACK_PEPPER;
}

/**
 * Generates a unique human-readable LostLink report code (e.g., LL-2026-8F4A92).
 */
export function generateReportCode(date = new Date()): string {
  const year = date.getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `LL-${year}-${suffix}`;
}

/**
 * Normalizes a verification answer safely: trims, lowercases, collapses internal spaces,
 * and strips surrounding punctuation so honest variations (" Batman! " vs "batman") match.
 */
export function normalizeVerificationAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[\s.,!?;:'"()\-_]+|[\s.,!?;:'"()\-_]+$/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Validates Finder-created verification question and answer bounds.
 */
export function validateVerificationQA(
  questionRaw: string,
  answerRaw: string
): { question: string; normalizedAnswer: string } {
  const question = questionRaw.trim().replace(/\s+/g, ' ');
  const normalizedAnswer = normalizeVerificationAnswer(answerRaw);

  if (question.length < VERIFICATION_QUESTION_MIN || question.length > VERIFICATION_QUESTION_MAX) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Verification question must be between ${VERIFICATION_QUESTION_MIN} and ${VERIFICATION_QUESTION_MAX} characters.`,
      { details: { verificationQuestion: ['Provide a clear, meaningful question only the owner can answer.'] } }
    );
  }
  if (normalizedAnswer.length < VERIFICATION_ANSWER_MIN || normalizedAnswer.length > VERIFICATION_ANSWER_MAX) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Verification answer must be between ${VERIFICATION_ANSWER_MIN} and ${VERIFICATION_ANSWER_MAX} characters.`,
      { details: { verificationAnswer: ['Avoid blank, single-character, or overly long answers.'] } }
    );
  }
  return { question, normalizedAnswer };
}

/**
 * Creates a CSPRNG salt and HMAC-SHA256 digest of the normalized answer.
 * Plaintext answers are NEVER persisted, returned, or logged.
 */
export function hashVerificationAnswer(
  normalizedAnswer: string,
  explicitSalt?: string,
  pepperOverride?: string
): { salt: string; hash: string } {
  const salt = explicitSalt ?? crypto.randomBytes(16).toString('hex');
  const pepper = resolvePepper(pepperOverride);
  const hash = crypto
    .createHmac('sha256', pepper)
    .update(`${salt}:${normalizedAnswer}`)
    .digest('hex');
  return { salt, hash };
}

/**
 * Constant-time verification check. Returns strictly boolean — never reveals closeness.
 */
export function verifyVerificationAnswer(
  suppliedRaw: string,
  salt: string,
  expectedHashHex: string,
  pepperOverride?: string
): boolean {
  const normalized = normalizeVerificationAnswer(suppliedRaw);
  if (!normalized || !salt || !expectedHashHex) return false;
  const { hash } = hashVerificationAnswer(normalized, salt, pepperOverride);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface AttemptEvaluation {
  attemptsUsed: number;
  attemptsRemaining: number;
  isLocked: boolean;
  lockedUntilMs: number | null;
}

/**
 * Pure helper evaluating 3-attempt lockout state for a claimant+item pair.
 */
export function evaluateVerificationAttempts(
  state: { attemptsUsed?: number; lockedUntilMs?: number | null } | null | undefined,
  nowMs = Date.now()
): AttemptEvaluation {
  const lockedUntil = state?.lockedUntilMs ?? null;
  if (lockedUntil && lockedUntil > nowMs) {
    return {
      attemptsUsed: state?.attemptsUsed ?? MAX_VERIFICATION_ATTEMPTS,
      attemptsRemaining: 0,
      isLocked: true,
      lockedUntilMs: lockedUntil,
    };
  }
  // If a prior lock has expired, reset counter cleanly for a fresh window.
  const used = lockedUntil && lockedUntil <= nowMs ? 0 : Math.max(0, state?.attemptsUsed ?? 0);
  const remaining = Math.max(0, MAX_VERIFICATION_ATTEMPTS - used);
  return {
    attemptsUsed: used,
    attemptsRemaining: remaining,
    isLocked: false,
    lockedUntilMs: null,
  };
}
