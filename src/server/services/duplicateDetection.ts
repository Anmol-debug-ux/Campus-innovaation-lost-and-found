import type { DuplicateCandidate, ItemCategory, ItemKind, PublicItemReport } from '@/types';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'of', 'to', 'for', 'with', 'near', 'and', 'or', 'is', 'was',
]);

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersect = 0;
  for (const token of a) {
    if (b.has(token)) intersect += 1;
  }
  return intersect / (a.size + b.size - intersect);
}

function daysBetween(dateA: string, dateB: string): number {
  const a = Date.parse(dateA);
  const b = Date.parse(dateB);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.abs(a - b) / (1000 * 60 * 60 * 24);
}

/**
 * Flags likely duplicate public reports before submission so users don't spam the board.
 */
export function findDuplicateCandidates(
  draft: {
    kind: ItemKind;
    name: string;
    category: ItemCategory;
    campusLocationId: string;
    eventDate: string;
  },
  existing: readonly PublicItemReport[]
): DuplicateCandidate[] {
  const draftTokens = tokenize(draft.name);
  const candidates: DuplicateCandidate[] = [];

  for (const item of existing) {
    if (item.kind !== draft.kind) continue;
    if (item.status === 'archived' || item.status === 'rejected' || item.status === 'returned') {
      continue;
    }

    const nameSim = jaccard(draftTokens, tokenize(item.name));
    const sameCat = item.category === draft.category ? 1 : 0;
    const sameLoc = item.campusLocationId === draft.campusLocationId ? 1 : 0;
    const dayDiff = daysBetween(draft.eventDate, item.eventDate);
    const dateScore = dayDiff <= 1 ? 1 : dayDiff <= 3 ? 0.7 : dayDiff <= 7 ? 0.35 : 0;

    const similarity = Math.round(
      (nameSim * 0.45 + sameCat * 0.25 + sameLoc * 0.15 + dateScore * 0.15) * 100
    );

    if (similarity >= 55) {
      const reasons: string[] = [];
      if (sameCat) reasons.push(`same category (${item.category})`);
      if (sameLoc) reasons.push(`same area (${item.locationLabel})`);
      if (dayDiff <= 3) reasons.push('reported within 3 days');
      if (nameSim >= 0.4) reasons.push('similar title');

      candidates.push({
        itemId: item.id,
        name: item.name,
        category: item.category,
        locationLabel: item.locationLabel,
        eventDate: item.eventDate,
        similarity,
        reason: reasons.join(', ') || 'Similar active report found.',
      });
    }
  }

  return candidates.sort((a, b) => b.similarity - a.similarity).slice(0, 5);
}
