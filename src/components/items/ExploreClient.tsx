'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, SlidersHorizontal } from 'lucide-react';
import { ItemCard } from '@/components/items/ItemCard';
import { CampusMap } from '@/components/map/CampusMap';
import { DEFAULT_CAMPUS_LOCATIONS, resolveCampusLocationId } from '@/config/campus';
import { ITEM_CATEGORIES, type PublicItemReport } from '@/types';

export function ExploreClient({
  initialItems,
  initialNextCursor = null,
}: {
  initialItems: PublicItemReport[];
  initialNextCursor?: string | null;
}) {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<PublicItemReport[]>(initialItems);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);

  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'' | 'lost' | 'found'>('');
  const [category, setCategory] = useState('');
  const [locationId, setLocationId] = useState('');
  const [from, setFrom] = useState('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [view, setView] = useState<'map' | 'list' | 'grid'>('grid');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFacetCount = (category ? 1 : 0) + (locationId ? 1 : 0) + (from ? 1 : 0) + (oldestFirst ? 1 : 0);

  useEffect(() => {
    const pq = searchParams.get('q');
    const pk = searchParams.get('kind');
    const pc = searchParams.get('category');
    if (pq !== null) setQ(pq);
    if (pk === 'lost' || pk === 'found') setKind(pk);
    if (pc) {
      const matched = ITEM_CATEGORIES.find((c) =>
        c.toLowerCase().startsWith(pc.toLowerCase())
      );
      if (matched) setCategory(matched);
    }
  }, [searchParams]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ cursor: nextCursor, limit: '24' });
      const res = await fetch(`/api/items?${params.toString()}`);
      const body = (await res.json()) as {
        ok: boolean;
        data?: PublicItemReport[];
        meta?: { nextCursor?: string | null };
      };
      if (res.ok && body.ok && body.data) {
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...body.data!.filter((i) => !seen.has(i.id))];
        });
        setNextCursor(body.meta?.nextCursor ?? null);
      }
    } finally {
      setLoadingMore(false);
    }
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items
      .filter((item) => {
        if (kind && item.kind !== kind) return false;
        if (category && item.category !== category) return false;
        if (locationId && resolveCampusLocationId(item.campusLocationId) !== locationId) {
          return false;
        }
        if (from && item.eventDate < from) return false;
        if (
          needle &&
          !`${item.name} ${item.publicDescription} ${item.locationLabel}`
            .toLowerCase()
            .includes(needle)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (oldestFirst ? 1 : -1) * a.eventDate.localeCompare(b.eventDate));
  }, [items, q, kind, category, locationId, from, oldestFirst]);

  return (
    <div className="wrap space-y-6">
      <div className="bento flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">
            Explore items
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Approved public listings only. Private marks and exact residence coordinates stay hidden.
          </p>
        </div>
        <p className="rounded-full bg-paper px-3.5 py-1.5 text-xs font-semibold tabular-nums text-navy">
          {filtered.length} result{filtered.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Filter bar */}
      <div className="bento space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 rounded-full bg-paper p-1" role="group" aria-label="Filter by item status">
            {[
              { value: '' as const, label: 'All' },
              { value: 'lost' as const, label: 'Lost' },
              { value: 'found' as const, label: 'Found' },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                aria-pressed={kind === opt.value}
                onClick={() => setKind(opt.value)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  kind === opt.value
                    ? opt.value === 'lost'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : opt.value === 'found'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-navy text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-full bg-paper p-1" role="group" aria-label="View mode">
            {(['grid', 'list', 'map'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={view === mode}
                onClick={() => setView(mode)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                  view === mode
                    ? 'bg-white text-navy shadow-sm'
                    : 'text-slate-600 hover:text-navy'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-2 sm:contents">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Search by item name"
                placeholder="Search by item name…"
                className="field pl-9"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`btn-secondary shrink-0 px-3.5 text-xs sm:hidden ${
                activeFacetCount > 0 ? 'border-amber-400/70 bg-amber-50 text-amber-900' : ''
              }`}
            >
              <SlidersHorizontal size={14} />
              Filters{activeFacetCount > 0 ? ` (${activeFacetCount})` : ''}
            </button>
          </div>
          <select
            aria-label="Filter by category"
            className={`field ${filtersOpen ? 'block' : 'hidden sm:block'}`}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by campus location"
            className={`field ${filtersOpen ? 'block' : 'hidden sm:block'}`}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
          >
            <option value="">All campus locations</option>
            {DEFAULT_CAMPUS_LOCATIONS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <div className={`flex gap-2 ${filtersOpen ? 'flex' : 'hidden sm:flex'}`}>
            <input
              type="date"
              aria-label="From date"
              className="field"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary shrink-0 px-3 text-xs"
              onClick={() => setOldestFirst((v) => !v)}
            >
              {oldestFirst ? 'Oldest' : 'Newest'}
            </button>
          </div>
        </div>
      </div>

      {view === 'map' ? (
        <CampusMap
          items={filtered}
          selectedLocationId={locationId || undefined}
          onSelectLocation={(id) => setLocationId((prev) => (prev === id ? '' : id))}
        />
      ) : filtered.length > 0 ? (
        <div className={`grid min-w-0 grid-cols-1 gap-3.5 sm:gap-4 ${view === 'list' ? '' : 'sm:grid-cols-2'}`}>
          {filtered.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <div className="bento py-10 text-center text-sm text-slate-500">
          No approved items match your current filters. Clear a filter or post a report.
        </div>
      )}

      {nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="btn-secondary"
          >
            {loadingMore ? 'Loading more…' : 'Load more reports'}
          </button>
        </div>
      )}
    </div>
  );
}
