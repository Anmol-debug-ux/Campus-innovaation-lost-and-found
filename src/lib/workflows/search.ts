import {
  PUBLIC_VISIBLE_STATUSES,
  type ItemFilterParams,
  type PaginatedResult,
  type PublicItemReport,
} from '@/types';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from './constants';
import { normalizeTokens } from './privacy';

const PUBLIC_STATUS_SET = new Set<string>(PUBLIC_VISIBLE_STATUSES);

/**
 * Filters, searches, sorts, and cursor-paginates public item reports.
 * Strictly ignores non-public statuses unless `allowAllStatuses` is explicitly set (admin/test).
 */
export function filterAndPaginatePublicItems(
  items: readonly PublicItemReport[],
  filters: ItemFilterParams,
  options?: { allowAllStatuses?: boolean },
): PaginatedResult<PublicItemReport> {
  const allowAll = options?.allowAllStatuses === true;
  const queryTokens = filters.q ? normalizeTokens(filters.q, false) : [];
  const rawQuery = filters.q?.trim().toLowerCase() ?? '';

  const filtered = items.filter((item) => {
    if (!allowAll && !PUBLIC_STATUS_SET.has(item.status)) {
      return false;
    }
    if (filters.status && item.status !== filters.status) {
      return false;
    }
    if (filters.kind && item.kind !== filters.kind) {
      return false;
    }
    if (filters.category && item.category !== filters.category) {
      return false;
    }
    if (filters.locationId && item.campusLocationId !== filters.locationId) {
      return false;
    }
    if (filters.from && item.eventDate < filters.from) {
      return false;
    }
    if (filters.to && item.eventDate > filters.to) {
      return false;
    }
    if (rawQuery.length > 0) {
      const haystack = [
        item.name,
        item.category,
        item.publicDescription,
        item.locationLabel,
        item.attributes.color,
        item.attributes.brand,
        item.attributes.material,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (queryTokens.length === 0) {
        return haystack.includes(rawQuery);
      }
      return queryTokens.every((token) => haystack.includes(token));
    }
    return true;
  });

  const sortOrder = filters.sort ?? 'newest';
  const sorted = [...filtered].sort((a, b) => {
    const dateCompare = a.eventDate.localeCompare(b.eventDate);
    if (dateCompare !== 0) {
      return sortOrder === 'oldest' ? dateCompare : -dateCompare;
    }
    const createdCompare = a.createdAt.localeCompare(b.createdAt);
    if (createdCompare !== 0) {
      return sortOrder === 'oldest' ? createdCompare : -createdCompare;
    }
    return sortOrder === 'oldest' ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id);
  });

  const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, filters.limit ?? DEFAULT_PAGE_LIMIT));
  let startIndex = 0;
  if (filters.cursor) {
    const decoded = Number.parseInt(filters.cursor, 10);
    if (Number.isInteger(decoded) && decoded >= 0) {
      startIndex = decoded;
    }
  }

  const page = sorted.slice(startIndex, startIndex + limit);
  const nextIndex = startIndex + page.length;
  const nextCursor = nextIndex < sorted.length ? String(nextIndex) : null;

  return {
    items: page,
    nextCursor,
    total: sorted.length,
  };
}
