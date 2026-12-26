import { describe, expect, it } from 'vitest';
import { findDuplicateCandidates } from '@/server/services/duplicateDetection';
import type { PublicItemReport } from '@/types';

const sampleApproved: PublicItemReport = {
  id: 'existing-1',
  kind: 'lost',
  name: 'Blue water-resistant backpack',
  category: 'Bags & Wallets',
  publicDescription: 'Blue laptop backpack lost near reading hall.',
  photoUrls: [],
  campusLocationId: 'central-library',
  locationLabel: 'Central Library',
  approxGeo: { lat: 26.7312, lng: 83.4331, radiusMeters: 45 },
  eventDate: '2026-12-24',
  approxTimeSlot: 'afternoon',
  attributes: { color: 'Blue' },
  status: 'approved',
  isHighValue: false,
  createdAt: '2026-12-24T10:00:00Z',
  updatedAt: '2026-12-24T10:00:00Z',
  approvedAt: '2026-12-24T11:00:00Z',
};

describe('duplicate report detection', () => {
  it('flags near-duplicate active reports in same zone and timeframe', () => {
    const hits = findDuplicateCandidates(
      {
        kind: 'lost',
        name: 'Blue water-resistant backpack',
        category: 'Bags & Wallets',
        campusLocationId: 'central-library',
        eventDate: '2026-12-24',
      },
      [sampleApproved]
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.similarity).toBeGreaterThanOrEqual(80);
  });

  it('ignores opposite-kind or returned reports', () => {
    const returned = { ...sampleApproved, id: 'old-1', status: 'returned' as const };
    const found = { ...sampleApproved, id: 'found-1', kind: 'found' as const };
    const hits = findDuplicateCandidates(
      {
        kind: 'lost',
        name: 'Blue water-resistant backpack',
        category: 'Bags & Wallets',
        campusLocationId: 'central-library',
        eventDate: '2026-12-24',
      },
      [returned, found]
    );
    expect(hits).toHaveLength(0);
  });
});
