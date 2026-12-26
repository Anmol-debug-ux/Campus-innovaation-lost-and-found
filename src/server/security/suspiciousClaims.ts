import { SUSPICIOUS_CLAIM_FLAG_THRESHOLD } from '@/config/constants';
import type { SuspiciousClaimSignal } from '@/types';

export interface SuspiciousClaimContext {
  accountAgeHours: number;
  isHighValueItem: boolean;
  rejectedClaimsLast30Days: number;
  secondsSinceItemPublished: number;
  answerReusedAcrossClaims: boolean;
  strikeCount: number;
}

export interface SuspiciousClaimEvaluation {
  score: number; // 0-100
  flagged: boolean;
  signals: SuspiciousClaimSignal[];
}

/**
 * Evaluates deterministic risk heuristics for ownership claims.
 * High-scoring claims are flagged for stricter admin review — never auto-approved.
 */
export function evaluateSuspiciousClaim(
  ctx: SuspiciousClaimContext
): SuspiciousClaimEvaluation {
  const signals: SuspiciousClaimSignal[] = [];

  if (ctx.isHighValueItem && ctx.accountAgeHours < 24) {
    signals.push({
      code: 'NEW_ACCOUNT_HIGH_VALUE',
      weight: 25,
      summary: 'Account is under 24 hours old and claiming a high-value item.',
    });
  }

  if (ctx.rejectedClaimsLast30Days >= 3) {
    signals.push({
      code: 'REPEATED_REJECTIONS',
      weight: 30,
      summary: `${ctx.rejectedClaimsLast30Days} claims rejected in the past 30 days.`,
    });
  }

  if (ctx.isHighValueItem && ctx.secondsSinceItemPublished >= 0 && ctx.secondsSinceItemPublished < 60) {
    signals.push({
      code: 'RAPID_CLAIM_AFTER_PUBLISH',
      weight: 15,
      summary: 'Claim submitted less than 60 seconds after item publication.',
    });
  }

  if (ctx.answerReusedAcrossClaims) {
    signals.push({
      code: 'DUPLICATE_ANSWER_PATTERN',
      weight: 25,
      summary: 'Ownership answer closely duplicates text from another claim.',
    });
  }

  if (ctx.strikeCount > 0) {
    signals.push({
      code: 'PRIOR_ABUSE_STRIKES',
      weight: Math.min(40, ctx.strikeCount * 20),
      summary: `Account has ${ctx.strikeCount} prior abuse strike(s).`,
    });
  }

  const score = Math.min(
    100,
    signals.reduce((acc, s) => acc + s.weight, 0)
  );

  return {
    score,
    flagged: score >= SUSPICIOUS_CLAIM_FLAG_THRESHOLD,
    signals,
  };
}
