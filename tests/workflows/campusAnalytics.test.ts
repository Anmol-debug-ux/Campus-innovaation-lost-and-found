import { describe, expect, it } from 'vitest';
import { computeCampusAnalytics } from '@/server/analytics/campusHotspots';
import type { PublicItemReport } from '@/types';

function report(overrides: Partial<PublicItemReport>): PublicItemReport {
  return {
    id: 'r1',
    kind: 'lost',
    name: 'Item',
    category: 'Electronics',
    publicDescription: 'Sample description',
    photoUrls: [],
    campusLocationId: 'central-library',
    locationLabel: 'Central Library',
    approxGeo: { lat: 26.7312, lng: 83.4331, radiusMeters: 45 },
    eventDate: '2026-12-20',
    approxTimeSlot: 'morning',
    attributes: {},
    status: 'approved',
    isHighValue: false,
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    approvedAt: '2026-12-20T10:30:00Z',
    ...overrides,
  };
}

describe('Campus hotspot analytics aggregation', () => {
  it('handles empty datasets safely with zero fabricated stats', () => {
    const empty = computeCampusAnalytics([]);
    expect(empty.dataSource).toBe('live_firestore');
    expect(empty.totalLost).toBe(0);
    expect(empty.totalFound).toBe(0);
    expect(empty.recoveryRatePct).toBe(0);
    expect(empty.avgRecoveryHours).toBeNull();
  });

  it('aggregates hotspots, recovery rate, and average recovery time accurately', () => {
    const res = computeCampusAnalytics([
      report({ id: '1', kind: 'lost', campusLocationId: 'central-library', locationLabel: 'Central Library' }),
      report({ id: '2', kind: 'lost', campusLocationId: 'central-library', locationLabel: 'Central Library' }),
      report({
        id: '3',
        kind: 'found',
        campusLocationId: 'canteen',
        locationLabel: 'Canteen',
        category: 'Keys',
        status: 'returned',
        createdAt: '2026-12-20T10:00:00Z',
        returnedAt: '2026-12-21T10:00:00Z',
      }),
      report({ id: '4', kind: 'found', status: 'rejected' }),
    ]);

    expect(res.totalLost).toBe(2);
    expect(res.totalFound).toBe(1);
    expect(res.totalReturned).toBe(1);
    expect(res.unresolved).toBe(2);
    expect(res.recoveryRatePct).toBe(33);
    expect(res.avgRecoveryHours).toBe(24);
    expect(res.topLostLocations[0]?.locationId).toBe('central-library');
    expect(res.topLostLocations[0]?.lostCount).toBe(2);
    expect(res.topFoundLocations[0]?.locationId).toBe('canteen');
    expect(res.topCategories[0]?.category).toBe('Electronics');
  });
});
