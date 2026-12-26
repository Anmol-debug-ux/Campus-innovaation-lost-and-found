'use client';

import { useEffect, useRef, useState } from 'react';
import type { CampusLocation, PublicItemReport } from '@/types';
import { getCampusCenterFromEnv } from '@/lib/workflows/campus';

interface CampusMapProps {
  locations: readonly CampusLocation[];
  items?: readonly PublicItemReport[];
  selectedLocationId?: string;
  onSelectLocation?: (locationId: string) => void;
  heightClassName?: string;
}

interface GoogleMapsGlobal {
  maps?: {
    Map: new (
      el: HTMLElement,
      opts: Record<string, unknown>,
    ) => { setMapTypeId: (id: string) => void };
    Marker: new (opts: Record<string, unknown>) => {
      addListener: (event: string, fn: () => void) => void;
      setMap: (map: unknown) => void;
    };
    Circle: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown) => void;
    };
  };
}

function getGoogleMaps(): GoogleMapsGlobal['maps'] | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { google?: GoogleMapsGlobal };
  return win.google?.maps ?? null;
}

/**
 * MMMUT Gorakhpur campus map.
 * - Uses Google Maps JS API (2D Roadmap / Satellite toggle) when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set.
 * - Gracefully falls back to an accessible interactive campus zone grid when no key is configured or loading fails.
 * - Public item pins use `approxGeo` centroids/fuzzed circles only (never exact coordinates).
 */
export function CampusMap({
  locations,
  items = [],
  selectedLocationId,
  onSelectLocation,
  heightClassName = 'h-80',
}: CampusMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<{ setMapTypeId: (id: string) => void } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');

  const itemCountsByZone = new Map<string, { lost: number; found: number }>();
  for (const item of items) {
    const existing = itemCountsByZone.get(item.campusLocationId) ?? { lost: 0, found: 0 };
    if (item.kind === 'lost') existing.lost += 1;
    else existing.found += 1;
    itemCountsByZone.set(item.campusLocationId, existing);
  }

  useEffect(() => {
    if (!apiKey || typeof window === 'undefined') return;
    if (getGoogleMaps()) {
      const id = window.setTimeout(() => setMapReady(true), 0);
      return () => window.clearTimeout(id);
    }

    const scriptId = 'lostlink-google-maps-script';
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      const onLoad = () => setMapReady(true);
      const onError = () => setLoadFailed(true);
      existing.addEventListener('load', onLoad);
      existing.addEventListener('error', onError);
      return () => {
        existing.removeEventListener('load', onLoad);
        existing.removeEventListener('error', onError);
      };
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => setMapReady(true);
    script.onerror = () => setLoadFailed(true);
    document.head.appendChild(script);
  }, [apiKey]);

  useEffect(() => {
    const gmaps = getGoogleMaps();
    if (!mapReady || !gmaps || !mapContainerRef.current) return;

    const center = getCampusCenterFromEnv();
    const map = new gmaps.Map(mapContainerRef.current, {
      center: { lat: center.lat, lng: center.lng },
      zoom: center.zoom,
      mapTypeId: mapType,
      streetViewControl: false,
      fullscreenControl: true,
    });
    mapInstanceRef.current = map;

    const overlays: Array<{ setMap: (m: unknown) => void }> = [];

    for (const loc of locations) {
      const isSelected = loc.id === selectedLocationId;
      const circle = new gmaps.Circle({
        map,
        center: loc.center,
        radius: loc.publicRadiusMeters,
        strokeColor: isSelected ? '#2457D6' : loc.isStaffedHandoverSpot ? '#0B1730' : '#35C3E8',
        strokeOpacity: 0.75,
        strokeWeight: isSelected ? 2 : 1,
        fillColor: isSelected ? '#2457D6' : loc.isStaffedHandoverSpot ? '#0B1730' : '#35C3E8',
        fillOpacity: isSelected ? 0.25 : 0.1,
      });
      overlays.push(circle);

      const marker = new gmaps.Marker({
        map,
        position: loc.center,
        title: `${loc.name}${loc.isStaffedHandoverSpot ? ' (Staffed Handover Desk)' : ''}`,
        label: loc.shortCode,
      });
      if (onSelectLocation) {
        marker.addListener('click', () => onSelectLocation(loc.id));
      }
      overlays.push(marker);
    }

    for (const item of items) {
      const marker = new gmaps.Marker({
        map,
        position: { lat: item.approxGeo.lat, lng: item.approxGeo.lng },
        title: `${item.kind.toUpperCase()}: ${item.name} (approximate area)`,
      });
      overlays.push(marker);
    }

    return () => {
      for (const overlay of overlays) {
        overlay.setMap(null);
      }
      mapInstanceRef.current = null;
    };
  }, [mapReady, locations, items, selectedLocationId, onSelectLocation, mapType]);

  const showLiveMap = Boolean(apiKey && mapReady && !loadFailed);

  return (
    <section
      aria-label="MMMUT Gorakhpur campus zones map"
      className="rounded-2xl border border-[#0B1730]/15 bg-[#F7F5EF] p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#0B1730]">Campus Zone Map (Approximate)</h3>
          <p className="text-xs text-[#0B1730]/65">
            Pins reflect approximate zone centers only to protect privacy.
          </p>
        </div>

        {showLiveMap ? (
          <div className="inline-flex rounded-lg border border-[#0B1730]/20 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMapType('roadmap');
                mapInstanceRef.current?.setMapTypeId('roadmap');
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mapType === 'roadmap' ? 'bg-[#0B1730] text-[#F7F5EF]' : 'text-[#0B1730]'
              }`}
            >
              2D Map
            </button>
            <button
              type="button"
              onClick={() => {
                setMapType('hybrid');
                mapInstanceRef.current?.setMapTypeId('hybrid');
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mapType === 'hybrid' ? 'bg-[#0B1730] text-[#F7F5EF]' : 'text-[#0B1730]'
              }`}
            >
              Satellite
            </button>
          </div>
        ) : (
          <span className="rounded-full bg-[#35C3E8]/20 px-2.5 py-1 text-[11px] font-medium text-[#0B1730]">
            Zone Grid Mode
          </span>
        )}
      </div>

      {showLiveMap && (
        <div
          ref={mapContainerRef}
          className={`mb-3 w-full overflow-hidden rounded-xl border border-[#0B1730]/15 ${heightClassName}`}
        />
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {locations.map((loc) => {
          const isSelected = loc.id === selectedLocationId;
          const counts = itemCountsByZone.get(loc.id);
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelectLocation?.(isSelected ? '' : loc.id)}
              aria-pressed={isSelected}
              className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                isSelected
                  ? 'border-[#2457D6] bg-[#2457D6]/10 ring-1 ring-[#2457D6]'
                  : 'border-[#0B1730]/15 bg-white hover:border-[#35C3E8]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex rounded bg-[#0B1730] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#F7F5EF]">
                    {loc.shortCode}
                  </span>
                  {loc.isStaffedHandoverSpot && (
                    <span className="rounded bg-[#35C3E8]/25 px-1.5 py-0.5 text-[10px] font-medium text-[#0B1730]">
                      Desk
                    </span>
                  )}
                  {loc.isSensitiveZone && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                      Fuzzed
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-xs font-medium text-[#0B1730]">{loc.name}</p>
              </div>
              {counts && (counts.lost > 0 || counts.found > 0) && (
                <div className="flex shrink-0 flex-col items-end gap-0.5 text-[10px] font-semibold">
                  {counts.lost > 0 && <span className="text-rose-700">{counts.lost}L</span>}
                  {counts.found > 0 && <span className="text-[#2457D6]">{counts.found}F</span>}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
