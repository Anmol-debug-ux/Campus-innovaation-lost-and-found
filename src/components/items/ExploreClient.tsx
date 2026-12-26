'use client';

import { useMemo, useState } from 'react';
import { ItemCard } from '@/components/items/ItemCard';
import { CampusMap } from '@/components/map/CampusMap';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import { ITEM_CATEGORIES, type PublicItemReport } from '@/types';

export function ExploreClient({ initialItems }: { initialItems: PublicItemReport[] }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [category, setCategory] = useState('');
  const [locationId, setLocationId] = useState('');
  const [from, setFrom] = useState('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [view, setView] = useState<'grid' | 'list' | 'map'>('grid');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return initialItems
      .filter((item) => {
        if (kind && item.kind !== kind) return false;
        if (category && item.category !== category) return false;
        if (locationId && item.campusLocationId !== locationId) return false;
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
  }, [initialItems, q, kind, category, locationId, from, oldestFirst]);

  return (
    <div className="wrap space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">Explore campus items</h1>
        <p className="mt-1 text-sm text-navy/75">
          Only admin-approved public projections appear here. Sensitive marks, contact info,
          and exact residence locations are withheld.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <input
          aria-label="Search items"
          placeholder="Search title, description, or zone…"
          className="field"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Report type" className="field" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All types</option>
          <option value="lost">Lost</option>
          <option value="found">Found</option>
        </select>
        <select aria-label="Category" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Campus zone"
          className="field"
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
        >
          <option value="">All campus zones</option>
          {DEFAULT_CAMPUS_LOCATIONS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="From date"
          className="field"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => setOldestFirst((v) => !v)}
          >
            {oldestFirst ? 'Oldest first' : 'Newest first'}
          </button>
          <button
            type="button"
            className={view === 'grid' ? 'btn text-xs' : 'btn-secondary text-xs'}
            onClick={() => setView('grid')}
          >
            Grid
          </button>
          <button
            type="button"
            className={view === 'list' ? 'btn text-xs' : 'btn-secondary text-xs'}
            onClick={() => setView('list')}
          >
            List
          </button>
          <button
            type="button"
            className={view === 'map' ? 'btn text-xs' : 'btn-secondary text-xs'}
            onClick={() => setView('map')}
          >
            Map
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
    </div>
  );
}
