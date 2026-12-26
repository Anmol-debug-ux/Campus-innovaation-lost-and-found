'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { CampusLocation, ItemFilterParams, PublicItemReport } from '@/types';
import { CampusMap } from '@/components/map/CampusMap';
import { ItemCard } from '@/components/items/ItemCard';
import { ItemFilters } from '@/components/items/ItemFilters';
import { DEFAULT_MMMUT_CAMPUS_LOCATIONS } from '@/lib/workflows/campus';
import { fetchCampusLocations, listPublicItems, WorkflowApiError } from '@/lib/workflows/client';

const INITIAL_FILTERS: ItemFilterParams = {
  sort: 'newest',
  limit: 12,
};

export function ExploreClient() {
  const [filters, setFilters] = useState<ItemFilterParams>(INITIAL_FILTERS);
  const [locations, setLocations] = useState<CampusLocation[]>([...DEFAULT_MMMUT_CAMPUS_LOCATIONS]);
  const [items, setItems] = useState<PublicItemReport[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(true);

  useEffect(() => {
    let active = true;
    void fetchCampusLocations().then((data) => {
      if (active) setLocations(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadPage = useCallback(async (nextFilters: ItemFilterParams, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await listPublicItems(nextFilters);
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      setNextCursor(res.nextCursor);
      setTotal(res.total);
    } catch (err) {
      if (err instanceof WorkflowApiError) {
        setError(err.message);
      } else {
        setError('Unable to load item listings right now.');
      }
      if (!append) setItems([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPage(filters, false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [filters, loadPage]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2457D6]">
            MMMUT Gorakhpur · Public Explorer
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#0B1730]">
            Explore Lost &amp; Found Items
          </h1>
          <p className="mt-1 text-sm text-[#0B1730]/70">
            Browse verified public listings only. Personal contacts and hidden marks are never shown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="rounded-xl border border-[#0B1730]/20 bg-white px-4 py-2 text-sm font-medium text-[#0B1730] transition hover:border-[#2457D6]"
          >
            {showMap ? 'Hide Map' : 'Show Map'}
          </button>
          <Link
            href="/report/lost"
            className="rounded-xl bg-[#0B1730] px-4 py-2 text-sm font-semibold text-[#F7F5EF] transition hover:bg-[#0B1730]/90"
          >
            Report Lost
          </Link>
          <Link
            href="/report/found"
            className="rounded-xl bg-[#2457D6] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1e4ab8]"
          >
            Report Found
          </Link>
        </div>
      </header>

      <ItemFilters
        filters={filters}
        locations={locations}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      {showMap && (
        <CampusMap
          locations={locations}
          items={items}
          selectedLocationId={filters.locationId}
          onSelectLocation={(locId) =>
            setFilters((prev) => ({
              ...prev,
              locationId: locId || undefined,
              cursor: undefined,
            }))
          }
        />
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">Listings temporarily unavailable</p>
          <p className="mt-1 text-xs">{error}</p>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-[#0B1730]/70">
        <span>
          {loading
            ? 'Loading reports…'
            : `Showing ${items.length}${typeof total === 'number' ? ` of ${total}` : ''} listing(s)`}
        </span>
      </div>

      {!loading && items.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-[#0B1730]/25 bg-[#F7F5EF] p-10 text-center">
          <p className="text-base font-semibold text-[#0B1730]">No matching reports found</p>
          <p className="mt-1 text-sm text-[#0B1730]/70">
            Try clearing some filters or submit a new lost/found report.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadPage({ ...filters, cursor: nextCursor }, true)}
            className="rounded-xl border border-[#0B1730]/20 bg-white px-6 py-2.5 text-sm font-semibold text-[#0B1730] transition hover:border-[#2457D6] disabled:opacity-60"
          >
            {loadingMore ? 'Loading more…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
