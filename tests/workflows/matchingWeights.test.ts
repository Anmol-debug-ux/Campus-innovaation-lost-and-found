import { describe, expect, it } from 'vitest';
import {
  generateMatchCandidates,
  MATCHING_ENGINE_VERSION,
  scoreLostFoundPair,
} from '@/server/matching/engine';
import { DEFAULT_MATCHING_WEIGHTS, type PublicItemReport } from '@/types';

function makeItem(overrides: Partial<PublicItemReport>): PublicItemReport {
  return {
    id: 'i-base',
    kind: 'lost',
    name: 'Blue Steel Water Bottle',
    category: 'Water Bottles & Essentials',
    publicDescription: 'Insulated blue Milton bottle left near reading room.',
    photoUrls: [],
    campusLocationId: 'central-library',
    locationLabel: 'Central Library',
    approxGeo: { lat: 26.7312, lng: 83.4331, radiusMeters: 45 },
    eventDate: '2026-12-24',
    approxTimeSlot: 'afternoon',
    attributes: { color: 'Blue', brand: 'Milton' },
    status: 'approved',
    isHighValue: false,
    createdAt: '2026-12-24T12:00:00Z',
    updatedAt: '2026-12-24T12:00:00Z',
    approvedAt: '2026-12-24T13:00:00Z',
    ...overrides,
  };
}

describe('Smart matching weights (rule-v2)', () => {
  it('sums configured weights exactly to 1.0 (25/20/20/20/10/5)', () => {
    const sum =
      DEFAULT_MATCHING_WEIGHTS.category +
      (DEFAULT_MATCHING_WEIGHTS.color ?? 0) +
      DEFAULT_MATCHING_WEIGHTS.location +
      DEFAULT_MATCHING_WEIGHTS.description +
      DEFAULT_MATCHING_WEIGHTS.date +
      (DEFAULT_MATCHING_WEIGHTS.brand ?? 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(MATCHING_ENGINE_VERSION).toBe('rule-v2');
  });

  it('scores colour and brand signals explicitly and skips returned/archived items', () => {
    const lost = makeItem({ id: 'l1', kind: 'lost' });
    const exactMatch = makeItem({ id: 'f1', kind: 'found' });
    const diffColor = makeItem({
      id: 'f2',
      kind: 'found',
      attributes: { color: 'Red', brand: 'Milton' },
    });
    const returned = makeItem({ id: 'f3', kind: 'found', status: 'returned' });

    const s1 = scoreLostFoundPair(lost, exactMatch);
    const s2 = scoreLostFoundPair(lost, diffColor);
    expect(s1.breakdown.color).toBe(100);
    expect(s1.breakdown.brand).toBe(100);
    expect(s2.breakdown.color).toBe(0);
    expect(s1.score - s2.score).toBe(20);

    const list = generateMatchCandidates(lost, [returned, exactMatch, lost]);
    expect(list).toHaveLength(1);
    expect(list[0]?.foundItemId).toBe('f1');
  });
});
