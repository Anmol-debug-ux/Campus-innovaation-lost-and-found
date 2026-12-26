import type { DuplicateCandidate, PublicItemReport } from '@/types';
import { DUPLICATE_SIMILARITY_THRESHOLD } from './constants';
import { computeTextSimilarity } from './matching';
import type { DuplicateCheckInput } from './validation';

const EXCLUDED_DUPLICATE_STATUSES = new Set(['rejected', 'archived']);

function absDaysDiff(aIso: string, bIso: string): number {
  const aMs = Date.parse(`${aIso}T00:00:00.000Z`);
  const bMs = Date.parse(`${bIso}T00:00:00.000Z`);
  if (Number.isNaN(aMs) || Number.isNaN(bMs)) return 999;
  return Math.abs(Math.round((aMs - bMs) / 86_400_000));
}

/**
 * Detects likely duplicate submissions against public reports of the same kind.
 * Strictly uses public fields so reporters cannot probe another user's private notes.
 */
export function detectDuplicateCandidates(
  draft: DuplicateCheckInput,
  existingPublicItems: readonly PublicItemReport[],
  threshold = DUPLICATE_SIMILARITY_THRESHOLD,
): DuplicateCandidate[] {
  const matches: DuplicateCandidate[] = [];

  for (const item of existingPublicItems) {
    if (draft.excludeItemId && item.id === draft.excludeItemId) continue;
    if (item.kind !== draft.kind) continue;
    if (EXCLUDED_DUPLICATE_STATUSES.has(item.status)) continue;

    const categoryScore = item.category === draft.category ? 100 : 0;
    const nameScore = computeTextSimilarity(draft.name, item.name, true);
    const locationScore = item.campusLocationId === draft.campusLocationId ? 100 : 0;
    const dayDiff = absDaysDiff(draft.eventDate, item.eventDate);
    const dateScore =
      dayDiff === 0 ? 100 : dayDiff === 1 ? 80 : dayDiff <= 3 ? 55 : dayDiff <= 7 ? 30 : 0;
    const descScore = draft.publicDescription
      ? computeTextSimilarity(draft.publicDescription, item.publicDescription, false)
      : 0;

    const hasDesc = Boolean(draft.publicDescription && draft.publicDescription.length >= 10);
    const similarity = Math.round(
      hasDesc
        ? categoryScore * 0.25 +
            nameScore * 0.35 +
            descScore * 0.15 +
            locationScore * 0.15 +
            dateScore * 0.1
        : categoryScore * 0.25 + nameScore * 0.45 + locationScore * 0.18 + dateScore * 0.12,
    );

    if (similarity < threshold) continue;

    const reasons: string[] = [];
    if (categoryScore === 100) reasons.push('same category');
    if (nameScore >= 50) reasons.push('very similar title');
    if (locationScore === 100) reasons.push(`same zone (${item.locationLabel})`);
    if (dayDiff <= 1) reasons.push('same/adjacent date');
    if (hasDesc && descScore >= 40) reasons.push('overlapping description');

    matches.push({
      itemId: item.id,
      name: item.name,
      category: item.category,
      locationLabel: item.locationLabel,
      eventDate: item.eventDate,
      similarity: Math.min(100, similarity),
      reason:
        reasons.length > 0
          ? `Matches ${reasons.join(', ')}.`
          : 'Similar listing details found.',
    });
  }

  return matches.sort((a, b) => b.similarity - a.similarity).slice(0, 5);
}
