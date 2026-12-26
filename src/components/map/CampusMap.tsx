'use client';

import { useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map,
  Pin,
} from '@vis.gl/react-google-maps';
import { CampusPreview } from '@/components/ui';
import { DEFAULT_CAMPUS_CENTER, DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import type { CampusLocation, PublicItemReport } from '@/types';

const ATTRIBUTION_IDS = ['gmp_git_agentskills_v1'];

export interface CampusMapProps {
  items?: readonly PublicItemReport[];
  locations?: readonly CampusLocation[];
  selectedLocationId?: string;
  onSelectLocation?: (locationId: string) => void;
  showControls?: boolean;
}

/**
 * Interactive MMMUT Gorakhpur campus map using `@vis.gl/react-google-maps`
 * and `AdvancedMarker` (zero legacy `google.maps.Marker` or callback services).
 * Automatically falls back to `CampusPreview` when no API key is configured.
 * Photorealistic 3D buildings are NOT assumed in Gorakhpur; 2D Roadmap / Satellite
 * is the reliable default with an optional vector tilt toggle.
 */
export function CampusMap({
  items = [],
  locations = DEFAULT_CAMPUS_LOCATIONS,
  selectedLocationId,
  onSelectLocation,
  showControls = true,
}: CampusMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';
  const defaultLat = Number(process.env.NEXT_PUBLIC_CAMPUS_LAT) || DEFAULT_CAMPUS_CENTER.lat;
  const defaultLng = Number(process.env.NEXT_PUBLIC_CAMPUS_LNG) || DEFAULT_CAMPUS_CENTER.lng;
  const defaultZoom = Number(process.env.NEXT_PUBLIC_CAMPUS_DEFAULT_ZOOM) || 16;
  const enable3dFlag = process.env.NEXT_PUBLIC_ENABLE_3D_MAP === 'true';

  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [tilted3d, setTilted3d] = useState(false);
  const [activePin, setActivePin] = useState<{
    id: string;
    title: string;
    subtitle: string;
    lat: number;
    lng: number;
    directionsUrl?: string;
  } | null>(null);

  if (!apiKey) {
    return <CampusPreview selectedId={selectedLocationId} onSelect={onSelectLocation} />;
  }

  return (
    <section
      aria-label="Interactive MMMUT Gorakhpur campus map"
      className="space-y-3 rounded-xl border border-navy/15 bg-white p-4"
    >
      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={mapTypeId === 'roadmap'}
              onClick={() => setMapTypeId('roadmap')}
              className={mapTypeId === 'roadmap' ? 'btn py-1.5 text-xs' : 'btn-secondary py-1.5 text-xs'}
            >
              2D Map
            </button>
            <button
              type="button"
              aria-pressed={mapTypeId === 'hybrid'}
              onClick={() => setMapTypeId('hybrid')}
              className={mapTypeId === 'hybrid' ? 'btn py-1.5 text-xs' : 'btn-secondary py-1.5 text-xs'}
            >
              Satellite
            </button>
            {enable3dFlag && (
              <button
                type="button"
                aria-pressed={tilted3d}
                onClick={() => setTilted3d((v) => !v)}
                className={tilted3d ? 'btn py-1.5 text-xs' : 'btn-secondary py-1.5 text-xs'}
              >
                {tilted3d ? 'Flat View' : 'Tilt 3D View'}
              </button>
            )}
          </div>
          <span className="text-xs text-navy/65">
            Approximate public pins only · Exact handover spots unlock post-approval
          </span>
        </div>
      )}

      {/* Explicit pixel height prevents silent 0x0 collapse (CF2). */}
      <div className="h-[420px] w-full overflow-hidden rounded-lg border border-navy/15">
        <APIProvider apiKey={apiKey} region="IN" language="en">
          <Map
            mapId={mapId}
            defaultCenter={{ lat: defaultLat, lng: defaultLng }}
            defaultZoom={defaultZoom}
            mapTypeId={mapTypeId}
            tilt={tilted3d ? 45 : 0}
            gestureHandling="greedy"
            streetViewControl={false}
            internalUsageAttributionIds={ATTRIBUTION_IDS}
          >
            {locations.map((loc) => {
              const isSelected = loc.id === selectedLocationId;
              return (
                <AdvancedMarker
                  key={`loc-${loc.id}`}
                  position={loc.center}
                  title={loc.name}
                  onClick={() => {
                    onSelectLocation?.(loc.id);
                    setActivePin({
                      id: `loc-${loc.id}`,
                      title: loc.name,
                      subtitle: loc.isStaffedHandoverSpot
                        ? 'Staffed handover desk'
                        : 'Campus zone (approximate public centroid)',
                      lat: loc.center.lat,
                      lng: loc.center.lng,
                      directionsUrl: loc.isStaffedHandoverSpot
                        ? `https://www.google.com/maps/dir/?api=1&destination=${loc.center.lat},${loc.center.lng}`
                        : undefined,
                    });
                  }}
                >
                  <Pin
                    background={isSelected ? '#35C3E8' : loc.isStaffedHandoverSpot ? '#0B1730' : '#64748B'}
                    borderColor="#FFFFFF"
                    glyphColor="#FFFFFF"
                  />
                </AdvancedMarker>
              );
            })}

            {items.map((item) => (
              <AdvancedMarker
                key={`item-${item.id}`}
                position={{ lat: item.approxGeo.lat, lng: item.approxGeo.lng }}
                title={`${item.kind.toUpperCase()}: ${item.name}`}
                onClick={() =>
                  setActivePin({
                    id: `item-${item.id}`,
                    title: `${item.kind === 'lost' ? 'Lost' : 'Found'}: ${item.name}`,
                    subtitle: `${item.locationLabel} (~${item.approxGeo.radiusMeters} m radius) · ${item.eventDate}`,
                    lat: item.approxGeo.lat,
                    lng: item.approxGeo.lng,
                  })
                }
              >
                <Pin
                  background={item.kind === 'lost' ? '#D97706' : '#2457D6'}
                  borderColor="#FFFFFF"
                  glyphColor="#FFFFFF"
                />
              </AdvancedMarker>
            ))}

            {activePin && (
              <InfoWindow
                position={{ lat: activePin.lat, lng: activePin.lng }}
                onCloseClick={() => setActivePin(null)}
              >
                <div className="max-w-[220px] p-1 text-navy">
                  <p className="text-sm font-bold">{activePin.title}</p>
                  <p className="mt-0.5 text-xs text-navy/75">{activePin.subtitle}</p>
                  {activePin.directionsUrl && (
                    <a
                      href={activePin.directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-xs font-semibold text-blue underline"
                    >
                      Get directions
                    </a>
                  )}
                </div>
              </InfoWindow>
            )}
          </Map>
        </APIProvider>
      </div>
    </section>
  );
}
