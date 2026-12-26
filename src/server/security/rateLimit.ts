import crypto from 'node:crypto';
import { getServerEnv } from '@/config/env';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { AppError } from './errors';

export interface RateLimitPolicy {
  max: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

const memoryBuckets = new Map<string, { count: number; resetAtMs: number }>();

function makeBucketKey(scope: string, identifier: string): string {
  const hash = crypto.createHash('sha256').update(`${scope}:${identifier}`).digest('hex').slice(0, 32);
  return `rl_${scope}_${hash}`;
}

async function checkUpstash(
  key: string,
  policy: RateLimitPolicy,
  url: string,
  token: string
): Promise<RateLimitResult> {
  const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', key],
      ['EXPIRE', key, policy.windowSeconds, 'NX'],
      ['TTL', key],
    ]),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Upstash returned HTTP ${res.status}`);
  }
  const results = (await res.json()) as Array<{ result?: number }>;
  const count = Number(results[0]?.result ?? 1);
  const ttl = Math.max(1, Number(results[2]?.result ?? policy.windowSeconds));
  return {
    allowed: count <= policy.max,
    remaining: Math.max(0, policy.max - count),
    resetAtMs: Date.now() + ttl * 1000,
  };
}

async function checkFirestore(key: string, policy: RateLimitPolicy): Promise<RateLimitResult> {
  const db = getAdminDb();
  const ref = db.collection('rateLimits').doc(key);
  const now = Date.now();
  const windowMs = policy.windowSeconds * 1000;

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as { count?: number; resetAtMs?: number } | undefined;

    if (!data || !data.resetAtMs || data.resetAtMs <= now) {
      const resetAtMs = now + windowMs;
      tx.set(ref, { count: 1, resetAtMs, expiresAt: new Date(resetAtMs) });
      return {
        allowed: true,
        remaining: Math.max(0, policy.max - 1),
        resetAtMs,
      };
    }

    const nextCount = (data.count ?? 0) + 1;
    tx.update(ref, { count: nextCount });
    return {
      allowed: nextCount <= policy.max,
      remaining: Math.max(0, policy.max - nextCount),
      resetAtMs: data.resetAtMs,
    };
  });
}

function checkMemory(key: string, policy: RateLimitPolicy): RateLimitResult {
  const now = Date.now();
  const windowMs = policy.windowSeconds * 1000;
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAtMs <= now) {
    const resetAtMs = now + windowMs;
    memoryBuckets.set(key, { count: 1, resetAtMs });
    return { allowed: true, remaining: Math.max(0, policy.max - 1), resetAtMs };
  }
  existing.count += 1;
  return {
    allowed: existing.count <= policy.max,
    remaining: Math.max(0, policy.max - existing.count),
    resetAtMs: existing.resetAtMs,
  };
}

export async function checkRateLimit(
  scope: string,
  identifier: string,
  policy: RateLimitPolicy
): Promise<RateLimitResult> {
  const env = getServerEnv();
  if (!env.RATE_LIMIT_ENABLED) {
    return {
      allowed: true,
      remaining: policy.max,
      resetAtMs: Date.now() + policy.windowSeconds * 1000,
    };
  }

  const key = makeBucketKey(scope, identifier);

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      return await checkUpstash(
        key,
        policy,
        env.UPSTASH_REDIS_REST_URL,
        env.UPSTASH_REDIS_REST_TOKEN
      );
    } catch {
      // Fall through to Firestore/memory fallback cleanly.
    }
  }

  if (isAdminReady()) {
    try {
      return await checkFirestore(key, policy);
    } catch {
      // Fall through to process-local memory limiter.
    }
  }

  return checkMemory(key, policy);
}

export async function enforceRateLimit(
  scope: string,
  identifier: string,
  policy: RateLimitPolicy
): Promise<void> {
  const result = await checkRateLimit(scope, identifier, policy);
  if (!result.allowed) {
    const retryAfterSec = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
    throw new AppError(
      'RATE_LIMITED',
      `Too many requests. Please try again in ${retryAfterSec} seconds.`
    );
  }
}

/**
 * Clears a rate-limit bucket (e.g., on successful login) so legitimate repeated logins never lock out.
 */
export async function resetRateLimit(scope: string, identifier: string): Promise<void> {
  const key = makeBucketKey(scope, identifier);
  memoryBuckets.delete(key);
  if (isAdminReady()) {
    await getAdminDb().collection('rateLimits').doc(key).delete().catch(() => undefined);
  }
}
