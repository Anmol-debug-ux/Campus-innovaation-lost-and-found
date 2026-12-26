'use client';

import { MapPin, ShieldCheck } from 'lucide-react';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';

/**
 * Compact schematic campus zone selector (zero external map APIs or keys required).
 */
export function CampusPreview({
  selectedId,
  onSelect,
}: {
  selectedId?: string;
  onSelect?: (locationId: string) => void;
}) {
  return (
    <section
      aria-label="MMMUT Gorakhpur schematic campus zones"
      className="rounded-xl bg-navy p-5 text-white"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-white/90">
          MMMUT Gorakhpur — Schematic Campus Zones
        </p>
        <span className="text-xs text-white/60">
          Approximate illustrative zones (not a navigation map)
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
        {DEFAULT_CAMPUS_LOCATIONS.map((loc) => {
          const isSelected = selectedId === loc.id;
          return (
            <button
              type="button"
              key={loc.id}
              aria-pressed={isSelected}
              onClick={() => onSelect?.(loc.id)}
              className={`flex items-start gap-2 rounded-md border p-3 text-left text-sm transition ${
                isSelected
                  ? 'border-cyan bg-cyan/20 text-white'
                  : 'border-white/20 text-white/90 hover:border-cyan/60'
              }`}
            >
              {loc.isStaffedHandoverSpot ? (
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-cyan" />
              ) : (
                <MapPin size={16} className="mt-0.5 shrink-0 text-white/70" />
              )}
              <span>
                <span className="block font-semibold">{loc.name}</span>
                <span className="block text-xs text-white/60">
                  {loc.isStaffedHandoverSpot ? 'Staffed handover desk' : 'Approximate public zone'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
