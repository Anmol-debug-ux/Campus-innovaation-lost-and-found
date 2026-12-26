import 'server-only';
import crypto from 'node:crypto';
import { getServerEnv } from '@/config/env';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { AppError } from '@/server/security/errors';

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function hashWithPepper(value: string): string {
  const env = getServerEnv();
  const pepper = env.OTP_HASH_PEPPER || env.INTERNAL_HMAC_SECRET || 'lostlink-dev-otp-pepper';
  if (env.NODE_ENV === 'production' && !env.OTP_HASH_PEPPER && !env.INTERNAL_HMAC_SECRET) {
    throw new AppError('INTERNAL_ERROR', 'OTP hashing secret is not configured.');
  }
  return crypto.createHmac('sha256', pepper).update(value).digest('hex');
}

export interface OtpChallengeDoc {
  id: string;
  uid: string;
  purpose: 'student_login' | 'account_recovery';
  phoneE164: string | null;
  codeHash: string | null;
  attempts: number;
  verified: boolean;
  expiresAtMs: number;
  createdAt: string;
}

/**
 * Creates a server-side OTP challenge record tied to a Firebase UID.
 * When `OTP_PROVIDER=firebase`, the client verifies the phone via Firebase Phone Auth
 * and passes `phoneIdToken` to `/api/auth/otp/verify`.
 */
export async function createOtpChallenge(params: {
  uid: string;
  purpose: OtpChallengeDoc['purpose'];
  phoneE164: string | null;
}): Promise<{ challengeId: string; expiresAtMs: number }> {
  const db = getAdminDb();
  const ref = db.collection('otpChallenges').doc();
  const expiresAtMs = Date.now() + OTP_TTL_MS;

  const doc: OtpChallengeDoc = {
    id: ref.id,
    uid: params.uid,
    purpose: params.purpose,
    phoneE164: params.phoneE164,
    codeHash: null,
    attempts: 0,
    verified: false,
    expiresAtMs,
    createdAt: new Date().toISOString(),
  };

  await ref.set(doc);
  return { challengeId: ref.id, expiresAtMs };
}

/**
 * Verifies an OTP challenge using either a Firebase Phone Auth ID token (recommended)
 * or a hashed 6-digit SMS code (when an external SMS provider writes `codeHash`).
 */
export async function verifyOtpChallenge(params: {
  challengeId: string;
  phoneIdToken?: string;
  code?: string;
}): Promise<OtpChallengeDoc> {
  const db = getAdminDb();
  const ref = db.collection('otpChallenges').doc(params.challengeId);

  const challenge = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new AppError('NOT_FOUND', 'OTP challenge was not found or has expired.');
    }

    const data = snap.data() as OtpChallengeDoc;
    if (data.verified) {
      throw new AppError('CONFLICT', 'This OTP challenge has already been used.');
    }
    if (data.expiresAtMs <= Date.now()) {
      throw new AppError('BAD_REQUEST', 'OTP challenge has expired. Request a new code.');
    }
    if (data.attempts >= MAX_OTP_ATTEMPTS) {
      throw new AppError('RATE_LIMITED', 'Too many failed OTP attempts.');
    }

    tx.update(ref, { attempts: data.attempts + 1 });
    return data;
  });

  if (params.phoneIdToken) {
    const decoded = await getAdminAuth().verifyIdToken(params.phoneIdToken, true);
    const verifiedPhone = decoded.phone_number;
    if (!verifiedPhone) {
      throw new AppError('FORBIDDEN', 'Provided token does not contain a verified phone number.');
    }
    if (challenge.phoneE164 && challenge.phoneE164 !== verifiedPhone) {
      throw new AppError('FORBIDDEN', 'Verified phone number does not match the account record.');
    }
  } else if (params.code && challenge.codeHash) {
    const suppliedHash = hashWithPepper(params.code);
    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(suppliedHash, 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      throw new AppError('INVALID_CREDENTIALS', 'Invalid OTP code.');
    }
  } else {
    throw new AppError(
      'BAD_REQUEST',
      'Firebase Phone Auth verification token is required for OTP verification.'
    );
  }

  await ref.update({ verified: true });
  return { ...challenge, verified: true };
}

export async function createRecoveryToken(uid: string): Promise<string> {
  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashWithPepper(rawToken);
  const db = getAdminDb();
  await db.collection('recoveryTokens').doc(tokenHash).set({
    uid,
    used: false,
    expiresAtMs: Date.now() + 15 * 60 * 1000,
    createdAt: new Date().toISOString(),
  });
  return rawToken;
}

export async function consumeRecoveryToken(rawToken: string): Promise<string> {
  const tokenHash = hashWithPepper(rawToken);
  const db = getAdminDb();
  const ref = db.collection('recoveryTokens').doc(tokenHash);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new AppError('INVALID_CREDENTIALS', 'Recovery token is invalid or expired.');
    }
    const data = snap.data() as { uid: string; used: boolean; expiresAtMs: number };
    if (data.used || data.expiresAtMs <= Date.now()) {
      throw new AppError('INVALID_CREDENTIALS', 'Recovery token is invalid or expired.');
    }
    tx.update(ref, { used: true });
    return data.uid;
  });
}
