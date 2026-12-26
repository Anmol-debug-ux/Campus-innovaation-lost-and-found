import { haversineDistanceMeters } from '@/server/security/geo';
import {
  DEFAULT_MATCHING_WEIGHTS,
  type MatchCandidate,
  type MatchConfidence,
  type MatchExplanation,
  type MatchingWeightsConfig,
  type MatchScoreBreakdown,
  type PublicItemReport,
} from '@/types';

export const MATCHING_ENGINE_VERSION = 'rule-v2';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'of', 'to', 'for', 'with', 'near',
  'from', 'and', 'or', 'is', 'was', 'were', 'it', 'my', 'has', 'have', 'this',
  'that', 'left', 'found', 'lost', 'item', 'inside', 'around', 'campus',
]);

function normalizeTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
  );
}

function buildTrigrams(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const grams = new Set<string>();
  if (cleaned.length < 3) {
    if (cleaned) grams.add(cleaned);
    return grams;
  }
  for (let i = 0; i <= cleaned.length - 3; i += 1) {
    grams.add(cleaned.slice(i, i + 3));
  }
  return grams;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const item of a) {
    if (b.has(item)) overlap += 1;
  }
  return overlap / (a.size + b.size - overlap);
}

function computeDateScore(lostDate: string, foundDate: string): { score: number; diffDays: number } {
  const lostMs = Date.parse(lostDate);
  const foundMs = Date.parse(foundDate);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { score: 0, diffDays: 999 };
  }
  // Signed difference: positive means found after lost (expected).
  const signedDays = (foundMs - lostMs) / (1000 * 60 * 60 * 24);
  if (signedDays < -2) {
    // Found more than 2 days before reported lost date -> unlikely.
    return { score: 10, diffDays: Math.round(Math.abs(signedDays)) };
  }
  const absDays = Math.abs(signedDays);
  if (absDays <= 1) return { score: 100, diffDays: Math.round(absDays) };
  if (absDays <= 3) return { score: 85, diffDays: Math.round(absDays) };
  if (absDays <= 7) return { score: 65, diffDays: Math.round(absDays) };
  if (absDays <= 14) return { score: 40, diffDays: Math.round(absDays) };
  if (absDays <= 30) return { score: 20, diffDays: Math.round(absDays) };
  return { score: 5, diffDays: Math.round(absDays) };
}

function computeAttributeScore(lost: PublicItemReport, found: PublicItemReport): {
  score: number;
  matched: string[];
} {
  const pairs: Array<['color' | 'brand' | 'material', string | undefined, string | undefined]> = [
    ['color', lost.attributes.color, found.attributes.color],
    ['brand', lost.attributes.brand, found.attributes.brand],
    ['material', lost.attributes.material, found.attributes.material],
  ];

  let comparable = 0;
  let matches = 0;
  const matchedLabels: string[] = [];

  for (const [label, a, b] of pairs) {
    if (a && b) {
      comparable += 1;
      if (a.trim().toLowerCase() === b.trim().toLowerCase()) {
        matches += 1;
        matchedLabels.push(`${label}: ${a.trim()}`);
      }
    }
  }

  if (comparable === 0) return { score: 35, matched: [] };
  return {
    score: Math.round((matches / comparable) * 100),
    matched: matchedLabels,
  };
}

function toConfidence(score: number): MatchConfidence {
  if (score >= 72) return 'high';
  if (score >= 48) return 'medium';
  return 'low';
}

/**
 * Evaluates a single lost/found pair using ONLY public projections
 * so private identifying details are never leaked into match explanations.
 */
export function scoreLostFoundPair(
  lost: PublicItemReport,
  found: PublicItemReport,
  weights: MatchingWeightsConfig = DEFAULT_MATCHING_WEIGHTS
): Omit<MatchCandidate, 'id' | 'createdAt'> {
  const categoryScore = lost.category === found.category ? 100 : 0;

  const nameTokenSim = jaccardSimilarity(normalizeTokens(lost.name), normalizeTokens(found.name));
  const nameTrigramSim = jaccardSimilarity(buildTrigrams(lost.name), buildTrigrams(found.name));
  const nameScore = Math.round((nameTokenSim * 0.65 + nameTrigramSim * 0.35) * 100);

  const descScore = Math.round(
    jaccardSimilarity(
      normalizeTokens(lost.publicDescription),
      normalizeTokens(found.publicDescription)
    ) * 100
  );

  const distanceMeters = haversineDistanceMeters(lost.approxGeo, found.approxGeo);
  const locationScore =
    lost.campusLocationId === found.campusLocationId
      ? 100
      : distanceMeters <= 100
        ? 90
        : distanceMeters <= 300
          ? 70
          : distanceMeters <= 600
            ? 45
            : distanceMeters <= 1500
              ? 20
              : 0;

  const { score: dateScore, diffDays } = computeDateScore(lost.eventDate, found.eventDate);
  const { score: attributeScore, matched: matchedAttrs } = computeAttributeScore(lost, found);

  const colorA = lost.attributes.color?.trim().toLowerCase();
  const colorB = found.attributes.color?.trim().toLowerCase();
  const colorScore = colorA && colorB ? (colorA === colorB ? 100 : 0) : 35;

  const brandA = lost.attributes.brand?.trim().toLowerCase();
  const brandB = found.attributes.brand?.trim().toLowerCase();
  const brandScore = brandA && brandB ? (brandA === brandB ? 100 : 0) : 35;

  // Combine description & title similarity cleanly when using the 20% text weight.
  const combinedTextScore = Math.round(nameScore * 0.55 + descScore * 0.45);

  const breakdown: MatchScoreBreakdown = {
    category: categoryScore,
    name: nameScore,
    description: descScore,
    location: locationScore,
    date: dateScore,
    attributes: attributeScore,
    color: colorScore,
    brand: brandScore,
  };

  const usesSplitColorBrand =
    weights.color !== undefined || weights.brand !== undefined;

  const totalScore = Math.round(
    usesSplitColorBrand
      ? breakdown.category * weights.category +
          colorScore * (weights.color ?? 0) +
          breakdown.location * weights.location +
          combinedTextScore * weights.description +
          breakdown.date * weights.date +
          brandScore * (weights.brand ?? 0)
      : breakdown.category * weights.category +
          breakdown.name * weights.name +
          breakdown.description * weights.description +
          breakdown.location * weights.location +
          breakdown.date * weights.date +
          breakdown.attributes * weights.attributes
  );

  const explanations: MatchExplanation[] = [];
  if (categoryScore === 100) {
    explanations.push({ signal: 'category', label: `Same category: ${lost.category}` });
  }
  if (nameScore >= 40) {
    explanations.push({ signal: 'name', label: `Title overlap score: ${nameScore}%` });
  }
  if (descScore >= 25) {
    explanations.push({ signal: 'description', label: `Public description similarity: ${descScore}%` });
  }
  if (lost.campusLocationId === found.campusLocationId) {
    explanations.push({ signal: 'location', label: `Same campus area: ${lost.locationLabel}` });
  } else if (distanceMeters <= 1500) {
    explanations.push({
      signal: 'location',
      label: `Reported ~${Math.round(distanceMeters)} m apart`,
    });
  }
  if (diffDays <= 14) {
    explanations.push({
      signal: 'date',
      label: diffDays === 0 ? 'Same day' : `${diffDays} day(s) apart`,
    });
  }
  if (matchedAttrs.length > 0) {
    explanations.push({
      signal: 'attributes',
      label: `Matching traits: ${matchedAttrs.join(', ')}`,
    });
  }

  return {
    lostItemId: lost.id,
    foundItemId: found.id,
    score: Math.max(0, Math.min(100, totalScore)),
    confidence: toConfidence(totalScore),
    breakdown,
    explanations,
    engineVersion: MATCHING_ENGINE_VERSION,
    // Always 'suggested' — never automatically declares two reports identical.
    status: 'suggested',
  };
}

/**
 * Generates top ranked suggested matches for a target report against opposite-kind reports.
 */
export function generateMatchCandidates(
  target: PublicItemReport,
  pool: readonly PublicItemReport[],
  options?: { minScore?: number; limit?: number; weights?: MatchingWeightsConfig }
): MatchCandidate[] {
  const minScore = options?.minScore ?? 30;
  const limit = options?.limit ?? 10;
  const now = new Date().toISOString();

  const matches: MatchCandidate[] = [];
  for (const candidate of pool) {
    if (candidate.id === target.id || candidate.kind === target.kind) continue;
    if (candidate.status === 'rejected' || candidate.status === 'archived' || candidate.status === 'returned') {
      continue;
    }

    const lost = target.kind === 'lost' ? target : candidate;
    const found = target.kind === 'found' ? target : candidate;
    const scored = scoreLostFoundPair(lost, found, options?.weights);

    if (scored.score >= minScore) {
      matches.push({
        ...scored,
        id: `${lost.id}__${found.id}`,
        createdAt: now,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}
