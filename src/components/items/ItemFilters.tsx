'use client';

import { ITEM_CATEGORIES, type CampusLocation, type ItemCategory, type ItemFilterParams, type ItemKind } from '@/types';

interface ItemFiltersProps {
  filters: ItemFilterParams;
  locations: readonly CampusLocation[];
  onChange: (next: ItemFilterParams) => void;
  onReset: () => void;
}

export function ItemFilters({ filters, locations, onChange, onReset }: ItemFiltersProps) {
  function update<K extends keyof ItemFilterParams>(key: K, value: ItemFilterParams[K]) {
    onChange({
      ...filters,
      [key]: value || undefined,
      cursor: undefined,
    });
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      aria-label="Filter Lost and Found reports"
      className="grid grid-cols-1 gap-3 rounded-2xl border border-[#0B1730]/15 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6"
    >
      <div className="sm:col-span-2 lg:col-span-2">
        <label htmlFor="filter-q" className="block text-xs font-semibold text-[#0B1730]">
          Search items
        </label>
        <input
          id="filter-q"
          type="search"
          value={filters.q ?? ''}
          onChange={(e) => update('q', e.target.value)}
          placeholder="Name, brand, color, keyword…"
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-[#F7F5EF]/50 px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none focus:ring-2 focus:ring-[#35C3E8]/40"
        />
      </div>

      <div>
        <label htmlFor="filter-kind" className="block text-xs font-semibold text-[#0B1730]">
          Type
        </label>
        <select
          id="filter-kind"
          value={filters.kind ?? ''}
          onChange={(e) => update('kind', (e.target.value || undefined) as ItemKind | undefined)}
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none"
        >
          <option value="">All (Lost &amp; Found)</option>
          <option value="lost">Lost</option>
          <option value="found">Found</option>
        </select>
      </div>

      <div>
        <label htmlFor="filter-category" className="block text-xs font-semibold text-[#0B1730]">
          Category
        </label>
        <select
          id="filter-category"
          value={filters.category ?? ''}
          onChange={(e) =>
            update('category', (e.target.value || undefined) as ItemCategory | undefined)
          }
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none"
        >
          <option value="">All categories</option>
          {ITEM_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="filter-location" className="block text-xs font-semibold text-[#0B1730]">
          Campus zone
        </label>
        <select
          id="filter-location"
          value={filters.locationId ?? ''}
          onChange={(e) => update('locationId', e.target.value)}
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none"
        >
          <option value="">All zones</option>
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="filter-sort" className="block text-xs font-semibold text-[#0B1730]">
          Sort
        </label>
        <select
          id="filter-sort"
          value={filters.sort ?? 'newest'}
          onChange={(e) => update('sort', e.target.value as 'newest' | 'oldest')}
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>

      <div>
        <label htmlFor="filter-from" className="block text-xs font-semibold text-[#0B1730]">
          From date
        </label>
        <input
          id="filter-from"
          type="date"
          value={filters.from ?? ''}
          onChange={(e) => update('from', e.target.value)}
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="filter-to" className="block text-xs font-semibold text-[#0B1730]">
          To date
        </label>
        <input
          id="filter-to"
          type="date"
          value={filters.to ?? ''}
          onChange={(e) => update('to', e.target.value)}
          className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-[#2457D6] focus:outline-none"
        />
      </div>

      <div className="flex items-end sm:col-span-2 lg:col-span-4 lg:justify-end">
        <button
          type="button"
          onClick={onReset}
          className="rounded-lg border border-[#0B1730]/20 bg-[#F7F5EF] px-4 py-2 text-xs font-semibold text-[#0B1730] transition hover:bg-[#0B1730] hover:text-[#F7F5EF]"
        >
          Reset filters
        </button>
      </div>
    </form>
  );
}
