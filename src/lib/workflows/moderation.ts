import type {
  AbuseReport,
  ClaimRequest,
  OwnershipAnswer,
  PrivateItemDetails,
  PublicItemReport,
  SuspiciousClaimSignal,
} from '@/types';
import { SUSPICIOUS_CLAIM_FLAG_THRESHOLD } from './constants';
import { normalizeTokens } from './privacy';

export interface SuspicionContext {
  accountCreatedAtIso: string;
  item: PublicItemReport;
  answers: readonly OwnershipAnswer[];
  rejectedClaimsLast30Days: number;
  priorClaimsByClaimant: readonly ClaimRequest[];
  openAbuseReportsAgainstClaimant: number;
  strikeCount: number;
  nowIso?: string;
}

export interface SuspicionEvaluation {
  score: number; // 0-100
  signals: SuspiciousClaimSignal[];
  shouldFlag: boolean;
}

function answersTokenSet(answers: readonly OwnershipAnswer[]): Set<string> {
  const combined = answers.map((a) => a.answer).join(' ');
  return new Set(normalizeTokens(combined, true));
}

function tokenJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const token of a) {
    if (b.has(token)) overlap += 1;
  }
  const union = a.size + b.size - overlap;
  return union === 0 ? 0 : overlap / union;
}

/**
 * Evaluates suspicious claim heuristics per `docs/SECURITY_RULES.md` §6.
 * Flags score >= 40 for Admin review — never silently approves or bans.
 */
export function evaluateClaimSuspicion(ctx: SuspicionContext): SuspicionEvaluation {
  const nowMs = Date.parse(ctx.nowIso ?? new Date().toISOString());
  const signals: SuspiciousClaimSignal[] = [];

  // 1. Account age < 24 hours claiming high-value item (+25)
  const accountCreatedMs = Date.parse(ctx.accountCreatedAtIso);
  if (
    ctx.item.isHighValue &&
    Number.isFinite(accountCreatedMs) &&
    Number.isFinite(nowMs) &&
    nowMs - accountCreatedMs < 86_400_000
  ) {
    signals.push({
      code: 'NEW_ACCOUNT_HIGH_VALUE',
      weight: 25,
      summary: 'Account created within the last 24 hours claiming a high-value item.',
    });
  }

  // 2. >= 3 rejected claims in the last 30 days (+30)
  if (ctx.rejectedClaimsLast30Days >= 3) {
    signals.push({
      code: 'REPEATED_REJECTIONS',
      weight: 30,
      summary: `${ctx.rejectedClaimsLast30Days} rejected claims in the last 30 days.`,
    });
  }

  // 3. Claim submitted within 60 seconds of publication on a high-value item (+15)
  if (ctx.item.isHighValue && ctx.item.approvedAt) {
    const approvedMs = Date.parse(ctx.item.approvedAt);
    if (Number.isFinite(approvedMs) && nowMs - approvedMs >= 0 && nowMs - approvedMs < 60_000) {
      signals.push({
        code: 'RAPID_CLAIM_AFTER_PUBLISH',
        weight: 15,
        summary: 'Claim submitted less than 60 seconds after a high-value listing went live.',
      });
    }
  }

  // 4. Duplicate/near-identical answer text copied across unrelated claims (+25)
  const currentTokens = answersTokenSet(ctx.answers);
  if (currentTokens.size >= 4) {
    const duplicated = ctx.priorClaimsByClaimant.some((prior) => {
      if (prior.itemId === ctx.item.id) return false;
      const priorTokens = answersTokenSet(prior.answers);
      return tokenJaccard(currentTokens, priorTokens) >= 0.85;
    });
    if (duplicated) {
      signals.push({
        code: 'DUPLICATE_ANSWER_PATTERN',
        weight: 25,
        summary: 'Ownership answers closely copy text used on a previous unrelated claim.',
      });
    }
  }

  // 5. Existing open abuse reports or strikeCount > 0 (+20 per strike/report, capped at 40)
  const penaltyUnits = Math.max(0, ctx.strikeCount) + Math.max(0, ctx.openAbuseReportsAgainstClaimant);
  if (penaltyUnits > 0) {
    const weight = Math.min(40, penaltyUnits * 20);
    signals.push({
      code: 'PRIOR_ABUSE_STRIKES',
      weight,
      summary: `Claimant has ${ctx.strikeCount} strike(s) and ${ctx.openAbuseReportsAgainstClaimant} open abuse report(s).`,
    });
  }

  const rawScore = signals.reduce((sum, s) => sum + s.weight, 0);
  const score = Math.min(100, rawScore);
  return {
    score,
    signals,
    shouldFlag: score >= SUSPICIOUS_CLAIM_FLAG_THRESHOLD,
  };
}

export interface ModerationDashboardSummary {
  pendingReviewItemsCount: number;
  flaggedItemsCount: number;
  duplicateSuspectedItemsCount: number;
  flaggedClaimsCount: number;
  openAbuseReportsCount: number;
  itemsWithAbuseReports: { itemId: string; name: string; abuseReportCount: number }[];
  highRiskClaims: { claimId: string; itemId: string; suspicionScore: number; status: ClaimRequest['status'] }[];
}

/**
 * Produces moderation metadata for Developer 1's Admin Dashboard (`/api/admin/**`).
 * Does not perform role checks itself — caller must enforce `items:moderate` / `abuse:manage`.
 */
export function buildModerationSummary(
  publicItems: readonly PublicItemReport[],
  privateItems: readonly PrivateItemDetails[],
  claims: readonly ClaimRequest[],
  abuseReports: readonly AbuseReport[],
): ModerationDashboardSummary {
  const publicById = new Map(publicItems.map((i) => [i.id, i]));

  const itemsWithAbuseReports = privateItems
    .filter((priv) => priv.abuseReportCount > 0)
    .map((priv) => ({
      itemId: priv.itemId,
      name: publicById.get(priv.itemId)?.name ?? priv.itemId,
      abuseReportCount: priv.abuseReportCount,
    }))
    .sort((a, b) => b.abuseReportCount - a.abuseReportCount);

  const highRiskClaims = claims
    .filter((c) => c.status === 'flagged' || c.suspicionScore >= SUSPICIOUS_CLAIM_FLAG_THRESHOLD)
    .map((c) => ({
      claimId: c.id,
      itemId: c.itemId,
      suspicionScore: c.suspicionScore,
      status: c.status,
    }))
    .sort((a, b) => b.suspicionScore - a.suspicionScore);

  return {
    pendingReviewItemsCount: publicItems.filter((i) => i.status === 'pending_review').length,
    flaggedItemsCount: publicItems.filter((i) => i.status === 'flagged').length,
    duplicateSuspectedItemsCount: privateItems.filter((p) => Boolean(p.duplicateOfItemId)).length,
    flaggedClaimsCount: claims.filter((c) => c.status === 'flagged').length,
    openAbuseReportsCount: abuseReports.filter((r) => r.status === 'open' || r.status === 'triaging').length,
    itemsWithAbuseReports,
    highRiskClaims,
  };
}
