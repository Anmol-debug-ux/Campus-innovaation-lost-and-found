import { resolveCampusLocationId } from '@/config/campus';
import type { PublicItemReport } from '@/types';

export interface LocationStat {
  locationId: string;
  label: string;
  lostCount: number;
  foundCount: number;
  returnedCount: number;
  totalCount: number;
}

export interface CategoryStat {
  category: string;
  count: number;
}

export interface CampusAnalyticsSummary {
  dataSource: 'live_firestore';
  totalLost: number;
  totalFound: number;
  totalReturned: number;
  unresolved: number;
  recoveryRatePct: number;
  avgRecoveryHours: number | null;
  topLostLocations: LocationStat[];
  topFoundLocations: LocationStat[];
  topCategories: CategoryStat[];
  locationStats: LocationStat[];
}

/**
 * Pure aggregation engine computing real MMMUT campus hotspot intelligence.
 * Never fabricates numbers — strictly reflects provided item reports.
 */
export function computeCampusAnalytics(items: readonly PublicItemReport[]): CampusAnalyticsSummary {
  let totalLost = 0;
  let totalFound = 0;
  let totalReturned = 0;
  let unresolved = 0;

  const recoveryDurationsHours: number[] = [];
  const locMap = new Map<string, LocationStat>();
  const catMap = new Map<string, number>();

  for (const item of items) {
    if (item.status === 'rejected' || item.status === 'archived') continue;

    if (item.kind === 'lost') totalLost += 1;
    if (item.kind === 'found') totalFound += 1;

    const isReturned = item.status === 'returned' || item.status === 'claimed';
    if (isReturned) {
      totalReturned += 1;
      if (item.returnedAt) {
        const startMs = Date.parse(item.createdAt);
        const endMs = Date.parse(item.returnedAt);
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
          recoveryDurationsHours.push((endMs - startMs) / (1000 * 60 * 60));
        }
      }
    } else {
      unresolved += 1;
    }

    const locId = resolveCampusLocationId(item.campusLocationId);
    const existing = locMap.get(locId) ?? {
      locationId: locId,
      label: item.locationLabel || locId,
      lostCount: 0,
      foundCount: 0,
      returnedCount: 0,
      totalCount: 0,
    };
    if (item.kind === 'lost') existing.lostCount += 1;
    if (item.kind === 'found') existing.foundCount += 1;
    if (isReturned) existing.returnedCount += 1;
    existing.totalCount += 1;
    locMap.set(locId, existing);

    catMap.set(item.category, (catMap.get(item.category) ?? 0) + 1);
  }

  const totalActiveOrReturned = totalLost + totalFound;
  const recoveryRatePct =
    totalActiveOrReturned > 0
      ? Math.round((totalReturned / totalActiveOrReturned) * 100)
      : 0;

  const avgRecoveryHours =
    recoveryDurationsHours.length > 0
      ? Number(
          (
            recoveryDurationsHours.reduce((sum, h) => sum + h, 0) /
            recoveryDurationsHours.length
          ).toFixed(1)
        )
      : null;

  const locationStats = Array.from(locMap.values()).sort(
    (a, b) => b.totalCount - a.totalCount
  );

  return {
    dataSource: 'live_firestore',
    totalLost,
    totalFound,
    totalReturned,
    unresolved,
    recoveryRatePct,
    avgRecoveryHours,
    topLostLocations: [...locationStats]
      .filter((l) => l.lostCount > 0)
      .sort((a, b) => b.lostCount - a.lostCount)
      .slice(0, 5),
    topFoundLocations: [...locationStats]
      .filter((l) => l.foundCount > 0)
      .sort((a, b) => b.foundCount - a.foundCount)
      .slice(0, 5),
    topCategories: Array.from(catMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    locationStats,
  };
}
