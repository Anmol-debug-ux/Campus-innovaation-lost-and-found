'use client';

import { MapPin, ShieldCheck } from 'lucide-react';
import { DEFAULT_CAMPUS_CENTER, DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';

/**
 * Shared accessible campus zone selector & fallback map preview.
 * Teammate builds the full Google Maps JS API component in `src/components/map/CampusMap.tsx`,
 * using this pattern as the automatic no-key / offline fallback.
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
      aria-label="MMMUT Gorakhpur campus zones (approximate preview)"
      className="rounded-xl bg-navy p-5 text-white"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-white/85">
          MMMUT Gorakhpur — Campus Zones (approx. {DEFAULT_CAMPUS_CENTER.lat.toFixed(4)}° N,{' '}
          {DEFAULT_CAMPUS_CENTER.lng.toFixed(4)}° E)
        </p>
        <span className="text-xs text-white/60">
          2D/Satellite Google Maps enables once API key is configured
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
