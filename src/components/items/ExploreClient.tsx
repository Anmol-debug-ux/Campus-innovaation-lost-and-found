'use client';

import { useMemo, useState } from 'react';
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
  const [items, setItems] = useState<PublicItemReport[]>(initialItems);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);

  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'' | 'lost' | 'found'>('');
  const [category, setCategory] = useState('');
  const [locationId, setLocationId] = useState('');
  const [from, setFrom] = useState('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [view, setView] = useState<'map' | 'list' | 'grid'>('map');

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ cursor: nextCursor, limit: '20' });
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
      <div>
        <h1 className="text-3xl font-extrabold">Explore campus items</h1>
        <p className="mt-1 text-sm text-navy/75">
          Only approved public reports appear here. Sensitive ownership marks, contact info,
          and exact residence locations are withheld.
        </p>
      </div>

      {/* Quick Lost / Found filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by item status">
          {[
            { value: '' as const, label: 'All Items' },
            { value: 'lost' as const, label: 'Lost Items' },
            { value: 'found' as const, label: 'Found Items' },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              aria-pressed={kind === opt.value}
              onClick={() => setKind(opt.value)}
              className={
                kind === opt.value
                  ? opt.value === 'lost'
                    ? 'btn bg-red-600 text-xs hover:bg-red-700'
                    : opt.value === 'found'
                      ? 'btn bg-green-600 text-xs hover:bg-green-700'
                      : 'btn text-xs'
                  : 'btn-secondary text-xs'
              }
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="View mode">
          {(['map', 'list', 'grid'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
              className={view === mode ? 'btn text-xs capitalize' : 'btn-secondary text-xs capitalize'}
            >
              {mode} view
            </button>
          ))}
        </div>
      </div>

      {/* Search & secondary filters */}
      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
        <input
          aria-label="Search by item name"
          placeholder="Search by item name…"
          className="field"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Filter by category"
          className="field"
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
          className="field"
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
        <div className="flex gap-2">
          <input
            type="date"
            aria-label="From date"
            className="field"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary shrink-0 text-xs"
            onClick={() => setOldestFirst((v) => !v)}
          >
            {oldestFirst ? 'Oldest' : 'Newest'}
          </button>
        </div>
      </div>

      {view === 'map' ? (
        <CampusMap
          items={filtered}
          selectedLocationId={locationId || undefined}
          onSelectLocation={(id) => setLocationId((prev) => (prev === id ? '' : id))}
        />
      ) : filtered.length > 0 ? (
        <div className={`grid gap-3 ${view === 'list' ? '' : 'sm:grid-cols-2'}`}>
          {filtered.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <p className="tag text-sm text-navy/75">
          No approved items match your current filters. Clear a filter or post a report.
        </p>
      )}

      {nextCursor && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="btn-secondary text-sm"
          >
            {loadingMore ? 'Loading more…' : 'Load more reports'}
          </button>
        </div>
      )}
    </div>
  );
}
