import {
  DEFAULT_MATCHING_WEIGHTS,
  type ItemCategory,
  type MatchCandidate,
  type MatchConfidence,
  type MatchExplanation,
  type MatchScoreBreakdown,
  type MatchingWeightsConfig,
  type PublicItemReport,
} from '@/types';
import { haversineDistanceMeters } from './campus';
import { COMPATIBLE_CATEGORY_GROUPS, MATCHING_ENGINE_VERSION } from './constants';
import { normalizeTokens } from './privacy';

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function jaccardSimilarity(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function characterTrigrams(text: string): string[] {
  const normalized = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalized.length < 3) {
    return normalized ? [normalized] : [];
  }
  const trigrams: string[] = [];
  for (let i = 0; i <= normalized.length - 3; i += 1) {
    trigrams.push(normalized.slice(i, i + 3));
  }
  return trigrams;
}

export function computeTextSimilarity(a: string, b: string, includeTrigrams: boolean): number {
  const tokensA = normalizeTokens(a, true);
  const tokensB = normalizeTokens(b, true);
  const tokenScore = jaccardSimilarity(tokensA, tokensB);
  if (!includeTrigrams) {
    return clampScore(tokenScore * 100);
  }
  const trigramScore = jaccardSimilarity(characterTrigrams(a), characterTrigrams(b));
  return clampScore((tokenScore * 0.65 + trigramScore * 0.35) * 100);
}

function areCompatibleCategories(a: ItemCategory, b: ItemCategory): boolean {
  return COMPATIBLE_CATEGORY_GROUPS.some((group) => group.includes(a) && group.includes(b));
}

function scoreCategory(a: PublicItemReport, b: PublicItemReport): { score: number; reason?: string } {
  if (a.category === b.category) {
    return { score: 100, reason: `Same category: ${a.category}` };
  }
  if (areCompatibleCategories(a.category, b.category)) {
    return { score: 40, reason: `Related categories: ${a.category} / ${b.category}` };
  }
  if (a.category === 'Other' || b.category === 'Other') {
    return { score: 25 };
  }
  return { score: 0 };
}

function scoreLocation(a: PublicItemReport, b: PublicItemReport): { score: number; reason?: string } {
  const distanceMeters = haversineDistanceMeters(a.approxGeo, b.approxGeo);
  if (a.campusLocationId === b.campusLocationId) {
    return {
      score: 100,
      reason: `Same campus zone: ${a.locationLabel}`,
    };
  }
  if (distanceMeters <= 50) {
    return { score: 100, reason: `Reported ~${distanceMeters} m apart near ${b.locationLabel}` };
  }
  if (distanceMeters >= 1500) {
    return { score: 0 };
  }
  // Linear decay from 100 at 50 m to 0 at 1500 m.
  const decayed = 100 * (1 - (distanceMeters - 50) / 1450);
  const rounded = clampScore(decayed);
  return {
    score: rounded,
    ...(rounded >= 45
      ? { reason: `Reported ~${distanceMeters} m apart near ${b.locationLabel}` }
      : {}),
  };
}

function daysBetween(lostIsoDate: string, foundIsoDate: string): number {
  const lostMs = Date.parse(`${lostIsoDate}T00:00:00.000Z`);
  const foundMs = Date.parse(`${foundIsoDate}T00:00:00.000Z`);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) return 999;
  return Math.round((foundMs - lostMs) / 86_400_000);
}

function scoreDate(lostItem: PublicItemReport, foundItem: PublicItemReport): { score: number; reason?: string } {
  const diffDays = daysBetween(lostItem.eventDate, foundItem.eventDate);
  if (diffDays === 0) {
    return { score: 100, reason: 'Reported on the same date' };
  }
  if (diffDays === -1) {
    return { score: 75, reason: 'Found within 1 day of the reported lost date (time-zone grace window)' };
  }
  if (diffDays < -1) {
    // Found well before the item was reported lost is unlikely, keep minimal score.
    return { score: diffDays >= -3 ? 10 : 0 };
  }
  if (diffDays <= 2) {
    return { score: 85, reason: `Found ${diffDays} day${diffDays === 1 ? '' : 's'} after lost date` };
  }
  if (diffDays <= 7) {
    return { score: 65, reason: `Found ${diffDays} days after lost date` };
  }
  if (diffDays <= 14) {
    return { score: 40, reason: `Found ${diffDays} days after lost date` };
  }
  if (diffDays <= 30) {
    return { score: clampScore(40 * (1 - (diffDays - 14) / 16)) };
  }
  return { score: 0 };
}

function scoreAttributes(a: PublicItemReport, b: PublicItemReport): { score: number; reason?: string } {
  const pairs: { key: 'color' | 'brand' | 'material'; label: string }[] = [
    { key: 'color', label: 'color' },
    { key: 'brand', label: 'brand' },
    { key: 'material', label: 'material' },
  ];

  let compared = 0;
  let matched = 0;
  const matchedLabels: string[] = [];

  for (const pair of pairs) {
    const valA = a.attributes[pair.key]?.trim().toLowerCase();
    const valB = b.attributes[pair.key]?.trim().toLowerCase();
    if (!valA || !valB) continue;
    compared += 1;
    if (valA === valB || valA.includes(valB) || valB.includes(valA)) {
      matched += 1;
      matchedLabels.push(pair.label);
    }
  }

  if (compared === 0) return { score: 0 };
  const score = clampScore((matched / compared) * 100);
  return {
    score,
    ...(matchedLabels.length > 0
      ? { reason: `Matching public attributes: ${matchedLabels.join(', ')}` }
      : {}),
  };
}

export function classifyMatchConfidence(score: number): MatchConfidence {
  if (score >= 75) return 'high';
  if (score >= 50) return 'medium';
  return 'low';
}

/**
 * Scores a single (lost, found) pair strictly from PUBLIC fields (`PublicItemReport`).
 * Never reads `itemsPrivate`, never reveals hidden details, and never auto-confirms ownership.
 */
export function scoreLostFoundPair(
  lostItem: PublicItemReport,
  foundItem: PublicItemReport,
  weights: MatchingWeightsConfig = DEFAULT_MATCHING_WEIGHTS,
): { score: number; confidence: MatchConfidence; breakdown: MatchScoreBreakdown; explanations: MatchExplanation[] } {
  const cat = scoreCategory(lostItem, foundItem);
  const nameScore = computeTextSimilarity(lostItem.name, foundItem.name, true);
  const descScore = computeTextSimilarity(
    lostItem.publicDescription,
    foundItem.publicDescription,
    false,
  );
  const loc = scoreLocation(lostItem, foundItem);
  const dt = scoreDate(lostItem, foundItem);
  const attr = scoreAttributes(lostItem, foundItem);

  const breakdown: MatchScoreBreakdown = {
    category: cat.score,
    name: nameScore,
    description: descScore,
    location: loc.score,
    date: dt.score,
    attributes: attr.score,
  };

  const weightSum =
    weights.category +
    weights.name +
    weights.description +
    weights.location +
    weights.date +
    weights.attributes;
  const safeSum = weightSum > 0 ? weightSum : 1;

  const weighted =
    (breakdown.category * weights.category +
      breakdown.name * weights.name +
      breakdown.description * weights.description +
      breakdown.location * weights.location +
      breakdown.date * weights.date +
      breakdown.attributes * weights.attributes) /
    safeSum;

  const score = clampScore(weighted);
  const explanations: MatchExplanation[] = [];

  if (cat.reason) explanations.push({ signal: 'category', label: cat.reason });
  if (nameScore >= 40) explanations.push({ signal: 'name', label: `Similar item name (${nameScore}% overlap)` });
  if (descScore >= 25) {
    explanations.push({ signal: 'description', label: `Shared description keywords (${descScore}% overlap)` });
  }
  if (loc.reason) explanations.push({ signal: 'location', label: loc.reason });
  if (dt.reason) explanations.push({ signal: 'date', label: dt.reason });
  if (attr.reason) explanations.push({ signal: 'attributes', label: attr.reason });

  return {
    score,
    confidence: classifyMatchConfidence(score),
    breakdown,
    explanations,
  };
}

export interface FindMatchesOptions {
  minScore?: number;
  limit?: number;
  weights?: MatchingWeightsConfig;
  nowIso?: string;
}

const MATCHABLE_STATUSES = new Set([
  'approved',
  'matched',
  'claim_pending',
]);

/** Generates ranked explainable `MatchCandidate[]` for a given item against opposite-kind public items. */
export function findMatchCandidates(
  sourceItem: PublicItemReport,
  candidates: readonly PublicItemReport[],
  options: FindMatchesOptions = {},
): MatchCandidate[] {
  const minScore = options.minScore ?? 30;
  const limit = options.limit ?? 10;
  const nowIso = options.nowIso ?? new Date().toISOString();

  const oppositeKind = sourceItem.kind === 'lost' ? 'found' : 'lost';
  const results: MatchCandidate[] = [];

  for (const candidate of candidates) {
    if (candidate.id === sourceItem.id) continue;
    if (candidate.kind !== oppositeKind) continue;
    if (!MATCHABLE_STATUSES.has(candidate.status)) continue;

    const lostItem = sourceItem.kind === 'lost' ? sourceItem : candidate;
    const foundItem = sourceItem.kind === 'found' ? sourceItem : candidate;
    const evaluated = scoreLostFoundPair(lostItem, foundItem, options.weights);

    if (evaluated.score < minScore) continue;

    results.push({
      id: `match_${lostItem.id}_${foundItem.id}`,
      lostItemId: lostItem.id,
      foundItemId: foundItem.id,
      score: evaluated.score,
      confidence: evaluated.confidence,
      breakdown: evaluated.breakdown,
      explanations: evaluated.explanations,
      engineVersion: MATCHING_ENGINE_VERSION,
      status: 'suggested',
      createdAt: nowIso,
    });
  }

  return results
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, limit));
}
