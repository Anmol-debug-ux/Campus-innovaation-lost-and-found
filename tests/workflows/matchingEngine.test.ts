import { describe, expect, it } from 'vitest';
import { generateMatchCandidates, scoreLostFoundPair } from '@/server/matching/engine';
import type { PublicItemReport } from '@/types';

function makeItem(overrides: Partial<PublicItemReport>): PublicItemReport {
  return {
    id: 'item-1',
    kind: 'lost',
    name: 'Black Casio FX-991EX scientific calculator',
    category: 'Electronics',
    publicDescription: 'Scientific calculator lost after morning exam with matte black cover.',
    photoUrls: [],
    campusLocationId: 'cse-department',
    locationLabel: 'CSE Department',
    approxGeo: { lat: 26.7315, lng: 83.4342, radiusMeters: 50 },
    eventDate: '2026-12-22',
    approxTimeSlot: 'morning',
    attributes: { color: 'Black', brand: 'Casio' },
    status: 'approved',
    isHighValue: false,
    createdAt: '2026-12-22T08:00:00Z',
    updatedAt: '2026-12-22T08:00:00Z',
    approvedAt: '2026-12-22T09:00:00Z',
    ...overrides,
  };
}

describe('rule-based matching engine', () => {
  it('ranks strong opposite-kind match high with explanations and never auto-confirms', () => {
    const lost = makeItem({ id: 'lost-1', kind: 'lost' });
    const strongFound = makeItem({
      id: 'found-1',
      kind: 'found',
      name: 'Black Casio scientific calculator',
      publicDescription: 'Found a matte black scientific calculator near lecture room.',
      eventDate: '2026-12-23',
      approxGeo: { lat: 26.7316, lng: 83.4341, radiusMeters: 50 },
    });
    const weakFound = makeItem({
      id: 'found-2',
      kind: 'found',
      name: 'Green steel water bottle',
      category: 'Water Bottles & Essentials',
      publicDescription: 'Bottle left on sports ground bench.',
      campusLocationId: 'sports-ground',
      locationLabel: 'Sports Ground & Pavilion',
      approxGeo: { lat: 26.7294, lng: 83.4348, radiusMeters: 80 },
      attributes: { color: 'Green' },
      eventDate: '2026-12-10',
    });

    const scored = scoreLostFoundPair(lost, strongFound);
    expect(scored.score).toBeGreaterThanOrEqual(72);
    expect(scored.confidence).toBe('high');
    expect(scored.status).toBe('suggested');
    expect(scored.explanations.length).toBeGreaterThanOrEqual(4);

    const candidates = generateMatchCandidates(lost, [weakFound, strongFound, lost]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.foundItemId).toBe('found-1');
    expect(candidates[0]?.status).toBe('suggested');
  });

  it('penalizes items found far before the reported lost date', () => {
    const lost = makeItem({ id: 'lost-2', kind: 'lost', eventDate: '2026-12-25' });
    const impossibleFound = makeItem({
      id: 'found-3',
      kind: 'found',
      eventDate: '2026-12-10',
    });

    const scored = scoreLostFoundPair(lost, impossibleFound);
    expect(scored.breakdown.date).toBeLessThanOrEqual(10);
  });
});
