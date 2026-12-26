'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Compass,
  ImageOff,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui';
import {
  DEFAULT_CAMPUS_LOCATIONS,
  SCHEMATIC_ZONE_LAYOUT,
  resolveCampusLocationId,
} from '@/config/campus';
import type { CampusLocation, PublicItemReport } from '@/types';

export interface CampusMapProps {
  items?: readonly PublicItemReport[];
  locations?: readonly CampusLocation[];
  selectedLocationId?: string;
  onSelectLocation?: (locationId: string) => void;
  showControls?: boolean;
  /** Selection mode highlights zones clearly when reporting an item. */
  selectionMode?: boolean;
}

const ZONE_FILL: Record<CampusLocation['kind'], { fill: string; stroke: string; accent: string }> = {
  gate: { fill: '#0B1730', stroke: '#35C3E8', accent: '#35C3E8' },
  security: { fill: '#0B1730', stroke: '#35C3E8', accent: '#35C3E8' },
  admin: { fill: '#E8EEF9', stroke: '#2457D6', accent: '#2457D6' },
  academic: { fill: '#EEF4FA', stroke: '#2457D6', accent: '#1D4ED8' },
  library: { fill: '#E2F5FA', stroke: '#0EA5C6', accent: '#0284C7' },
  dining: { fill: '#FEF3C7', stroke: '#D97706', accent: '#B45309' },
  hostel: { fill: '#F1F5F9', stroke: '#64748B', accent: '#475569' },
  sports: { fill: '#DCFCE7', stroke: '#16A34A', accent: '#15803D' },
  other: { fill: '#F3E8FF', stroke: '#7C3AED', accent: '#6D28D9' },
};

function getMarkerPosition(
  zoneId: string,
  indexInZone: number,
  totalInZone: number
): { cx: number; cy: number } {
  const layout = SCHEMATIC_ZONE_LAYOUT[zoneId] ?? { x: 450, y: 280, w: 120, h: 80, labelShort: '' };
  const centerX = layout.x + layout.w / 2;
  const centerY = layout.y + layout.h / 2;

  if (totalInZone <= 1) {
    return { cx: centerX, cy: centerY - 22 };
  }

  const cols = Math.min(totalInZone, 4);
  const col = indexInZone % cols;
  const row = Math.floor(indexInZone / cols);
  const spacingX = 28;
  const spacingY = 26;
  const offsetX = (col - (cols - 1) / 2) * spacingX;
  const offsetY = -22 + row * spacingY;
  return { cx: centerX + offsetX, cy: centerY + offsetY };
}

/**
 * LostLink custom interactive schematic campus map for MMMUT Gorakhpur.
 * 100% self-contained SVG — requires zero external map services, API keys, or billing.
 * Approximate illustrative layout only; not a geographically accurate navigation map.
 */
export function CampusMap({
  items = [],
  locations = DEFAULT_CAMPUS_LOCATIONS,
  selectedLocationId,
  onSelectLocation,
  showControls = true,
  selectionMode = false,
}: CampusMapProps) {
  const [zoom, setZoom] = useState(1);
  const [activeItem, setActiveItem] = useState<PublicItemReport | null>(null);

  const canonicalSelected = selectedLocationId
    ? resolveCampusLocationId(selectedLocationId)
    : undefined;

  const itemsByZone = useMemo(() => {
    const map = new Map<string, PublicItemReport[]>();
    for (const item of items) {
      const zoneId = resolveCampusLocationId(item.campusLocationId);
      const list = map.get(zoneId) ?? [];
      list.push(item);
      map.set(zoneId, list);
    }
    return map;
  }, [items]);

  const activeLostCount = items.filter((i) => i.kind === 'lost').length;
  const activeFoundCount = items.filter((i) => i.kind === 'found').length;

  const zoomIn = () => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))));
  const zoomOut = () => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
  const resetZoom = () => setZoom(1);

  return (
    <section
      aria-label="LostLink schematic campus map for MMMUT Gorakhpur"
      className="space-y-3 rounded-3xl border border-navy/[0.06] bg-white p-5 shadow-bento"
    >
      {/* Header + Zoom controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-navy">
            <Compass size={18} className="text-blue" />
            MMMUT Gorakhpur — Campus Map
          </h3>
          <p className="text-xs text-navy/65">
            Schematic campus map (illustrative layout only, not a geographically accurate navigation map).
          </p>
        </div>

        {showControls && (
          <div className="flex items-center gap-1.5" role="group" aria-label="Map zoom controls">
            <button
              type="button"
              onClick={zoomOut}
              disabled={zoom <= 0.75}
              aria-label="Zoom out"
              className="btn-secondary h-8 w-8 p-0 disabled:opacity-40"
            >
              <Minus size={14} />
            </button>
            <span className="min-w-[46px] text-center text-xs font-semibold text-navy/80">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={zoom >= 2}
              aria-label="Zoom in"
              className="btn-secondary h-8 w-8 p-0 disabled:opacity-40"
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              onClick={resetZoom}
              aria-label="Reset zoom"
              className="btn-secondary h-8 w-8 p-0"
            >
              <RotateCcw size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Scrollable zoomable canvas */}
      <div className="relative overflow-auto rounded-xl border border-navy/15 bg-[#ECE8DC]">
        <div
          className="min-w-[460px] sm:min-w-0"
          style={{
            width: `${zoom * 100}%`,
            transition: 'width 180ms ease-out',
          }}
        >
          <svg
            viewBox="0 0 1000 620"
            role="img"
            aria-label="Interactive schematic map of MMMUT Gorakhpur showing labeled campus locations and lost or found item markers"
            className="block h-auto w-full select-none"
          >
            <defs>
              <pattern id="ll-campus-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path
                  d="M 40 0 L 0 0 0 40"
                  fill="none"
                  stroke="#0B1730"
                  strokeOpacity="0.05"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            {/* Campus grounds background */}
            <rect width="1000" height="620" fill="#F1EDE1" />
            <rect width="1000" height="620" fill="url(#ll-campus-grid)" />

            {/* Decorative green lawns / quads */}
            <rect x="40" y="45" width="920" height="545" rx="26" fill="#E8F0E1" stroke="#CBD5C0" strokeWidth="2" />
            <ellipse cx="480" cy="235" rx="185" ry="26" fill="#DCE8D2" />
            <circle cx="150" cy="480" r="52" fill="#D4E5C7" />
            <circle cx="845" cy="495" r="58" fill="#D4E5C7" />

            {/* Campus internal road network */}
            <g stroke="#CBD5E1" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" fill="none">
              <path d="M 500 545 L 500 225" />
              <path d="M 245 230 L 755 230" />
              <path d="M 150 405 L 675 405" />
              <path d="M 255 230 L 255 405" />
              <path d="M 675 230 L 675 405" />
            </g>
            <g stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="8 8" fill="none" opacity="0.85">
              <path d="M 500 545 L 500 225" />
              <path d="M 245 230 L 755 230" />
              <path d="M 150 405 L 675 405" />
            </g>

            {/* Subtle compass badge */}
            <g transform="translate(930, 520)">
              <circle r="24" fill="#FFFFFF" fillOpacity="0.92" stroke="#0B1730" strokeOpacity="0.2" strokeWidth="1.5" />
              <polygon points="0,-14 5,4 0,0 -5,4" fill="#0B1730" />
              <text y="-17" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0B1730">
                N
              </text>
            </g>

            {/* Subtle trees */}
            {[
              [125, 455], [175, 495], [135, 515], [820, 470], [870, 505], [840, 535],
              [265, 130], [720, 125], [260, 525], [680, 525],
            ].map(([tx, ty], i) => (
              <circle key={i} cx={tx} cy={ty} r="9" fill="#9BC289" stroke="#78A464" strokeWidth="1.2" />
            ))}

            {/* Building Zones */}
            {locations.map((loc) => {
              const layout = SCHEMATIC_ZONE_LAYOUT[loc.id];
              if (!layout) return null;
              const style = ZONE_FILL[loc.kind];
              const isSelected = canonicalSelected === loc.id;
              const isGate = loc.id === 'main-gate';
              const zoneItems = itemsByZone.get(loc.id) ?? [];

              return (
                <g
                  key={loc.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${loc.name}${loc.isStaffedHandoverSpot ? ', staffed handover desk' : ''}${zoneItems.length ? `, ${zoneItems.length} item marker(s)` : ''}`}
                  onClick={() => {
                    onSelectLocation?.(loc.id);
                    if (selectionMode) setActiveItem(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectLocation?.(loc.id);
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  {/* Soft shadow */}
                  <rect
                    x={layout.x + 3}
                    y={layout.y + 4}
                    width={layout.w}
                    height={layout.h}
                    rx={isGate ? 24 : 14}
                    fill="#0B1730"
                    fillOpacity="0.1"
                  />
                  {/* Zone footprint */}
                  <rect
                    x={layout.x}
                    y={layout.y}
                    width={layout.w}
                    height={layout.h}
                    rx={isGate ? 24 : 14}
                    fill={isSelected ? '#D8F3FB' : style.fill}
                    stroke={isSelected ? '#0EA5C6' : style.stroke}
                    strokeWidth={isSelected ? 3.5 : loc.isSensitiveZone ? 2 : 1.75}
                    strokeDasharray={loc.isSensitiveZone ? '6 4' : undefined}
                  />
                  {/* Label */}
                  <text
                    x={layout.x + layout.w / 2}
                    y={layout.y + layout.h - (isGate ? 22 : 18)}
                    textAnchor="middle"
                    fontSize={isGate ? '14' : '13'}
                    fontWeight="700"
                    fill={isGate && !isSelected ? '#FFFFFF' : '#0B1730'}
                  >
                    {loc.name}
                  </text>
                  {!isGate && (
                    <text
                      x={layout.x + layout.w / 2}
                      y={layout.y + layout.h - 5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="500"
                      fill="#0B1730"
                      fillOpacity="0.6"
                    >
                      {loc.isStaffedHandoverSpot
                        ? 'Staffed handover desk'
                        : loc.isSensitiveZone
                          ? 'Approximate hostel zone'
                          : 'Campus zone'}
                    </text>
                  )}

                  {/* Count badge in top-right corner when items exist */}
                  {zoneItems.length > 0 && (
                    <g transform={`translate(${layout.x + layout.w - 18}, ${layout.y + 18})`}>
                      <circle r="11" fill="#0B1730" />
                      <text
                        y="3.5"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="#FFFFFF"
                      >
                        {zoneItems.length}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Lost (Red) and Found (Green) Item Markers */}
            {Array.from(itemsByZone.entries()).map(([zoneId, zoneItems]) =>
              zoneItems.map((item, idx) => {
                const { cx, cy } = getMarkerPosition(zoneId, idx, zoneItems.length);
                const isLost = item.kind === 'lost';
                const isActive = activeItem?.id === item.id;
                const fill = isLost ? '#DC2626' : '#16A34A';

                return (
                  <g
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${isLost ? 'Lost' : 'Found'} item: ${item.name} at ${item.locationLabel}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveItem(item);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        setActiveItem(item);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {isActive && (
                      <circle cx={cx} cy={cy} r="17" fill={fill} fillOpacity="0.22" />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 12 : 10}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                    />
                    <text
                      x={cx}
                      y={cy + 3.5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="800"
                      fill="#FFFFFF"
                    >
                      {isLost ? 'L' : 'F'}
                    </text>
                  </g>
                );
              })
            )}
          </svg>
        </div>

        {/* Empty-state overlay hint when viewing map with zero real reports */}
        {items.length === 0 && !selectionMode && (
          <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-navy/85 px-3 py-1.5 text-xs font-medium text-white shadow">
            No matching approved item markers yet
          </div>
        )}
      </div>

      {/* Selected Marker Popup Card */}
      {activeItem && (
        <div
          role="dialog"
          aria-label={`Details for ${activeItem.name}`}
          className="flex flex-col gap-4 rounded-xl border border-navy/15 bg-paper p-4 sm:flex-row sm:items-start"
        >
          <div className="flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-navy/10 bg-white sm:w-28">
            {activeItem.photoUrls[0]?.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- external Firebase Storage download URL
              <img
                src={activeItem.photoUrls[0].url}
                alt={activeItem.photoUrls[0].alt || activeItem.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-1 text-navy/40">
                <ImageOff size={20} />
                <span className="text-[10px]">No photo</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-block rounded px-2 py-0.5 text-xs font-bold uppercase text-white ${
                    activeItem.kind === 'lost' ? 'bg-red-600' : 'bg-green-600'
                  }`}
                >
                  {activeItem.kind}
                </span>
                <Badge text={activeItem.category} tone="neutral" />
              </div>
              <button
                type="button"
                aria-label="Close item popup"
                onClick={() => setActiveItem(null)}
                className="rounded p-1 text-navy/60 hover:bg-navy/10 hover:text-navy"
              >
                <X size={16} />
              </button>
            </div>
            <h4 className="font-display text-lg font-extrabold text-navy">{activeItem.name}</h4>
            <p className="text-sm text-navy/80">{activeItem.publicDescription}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-navy/65">
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} /> {activeItem.locationLabel} (approximate)
              </span>
              <span>Date: {activeItem.eventDate}</span>
            </p>
            <div className="pt-1">
              <Link href={`/item/${activeItem.id}`} className="btn py-1.5 text-xs">
                View Details
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-navy/10 pt-3 text-xs text-navy/75">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">
            L
          </span>
          Lost item ({activeLostCount})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-green-600 text-[9px] font-bold text-white">
            F
          </span>
          Found item ({activeFoundCount})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck size={14} className="text-blue" />
          Staffed handover desk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 rounded-sm border border-dashed border-slate-500 bg-slate-100" />
          Sensitive hostel zone (approximate only)
        </span>
      </div>
    </section>
  );
}
