import type { ApproxGeoPointDTO, CampusLocation, GeoPointDTO } from '@/types';
import { DEFAULT_CAMPUS_CENTER } from './constants';

/**
 * Fallback campus zones for MMMUT Gorakhpur (approximate, configurable).
 * Production data should be loaded from Developer 1's `GET /api/campus/locations`.
 */
export const DEFAULT_MMMUT_CAMPUS_LOCATIONS: readonly CampusLocation[] = [
  {
    id: 'main-gate-security',
    name: 'Main Gate & Central Security Office',
    shortCode: 'SEC',
    kind: 'security',
    center: { lat: 26.7322, lng: 83.4316 },
    publicRadiusMeters: 35,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'admin-lost-found',
    name: 'Administrative Block (Lost & Found Desk)',
    shortCode: 'ADM',
    kind: 'admin',
    center: { lat: 26.7313, lng: 83.4329 },
    publicRadiusMeters: 35,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'central-library',
    name: 'Central Library',
    shortCode: 'LIB',
    kind: 'library',
    center: { lat: 26.7308, lng: 83.4336 },
    publicRadiusMeters: 40,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'academic-block',
    name: 'Academic Block / Lecture Hall Complex',
    shortCode: 'LHC',
    kind: 'academic',
    center: { lat: 26.7302, lng: 83.4331 },
    publicRadiusMeters: 50,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'cse-department',
    name: 'CSE Department',
    shortCode: 'CSE',
    kind: 'academic',
    center: { lat: 26.7299, lng: 83.4342 },
    publicRadiusMeters: 45,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'ece-ee-department',
    name: 'ECE / EE Department',
    shortCode: 'ECE',
    kind: 'academic',
    center: { lat: 26.7295, lng: 83.4328 },
    publicRadiusMeters: 45,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'cafeteria-sac',
    name: 'Cafeteria & Student Activity Centre',
    shortCode: 'SAC',
    kind: 'dining',
    center: { lat: 26.7309, lng: 83.4348 },
    publicRadiusMeters: 45,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'sports-ground',
    name: 'Sports Ground & Stadium',
    shortCode: 'SPT',
    kind: 'sports',
    center: { lat: 26.7289, lng: 83.4352 },
    publicRadiusMeters: 60,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'hostel-zone',
    name: 'Residential Hostel Zone',
    shortCode: 'HST',
    kind: 'hostel',
    center: { lat: 26.7284, lng: 83.4323 },
    publicRadiusMeters: 120,
    isStaffedHandoverSpot: false,
    isSensitiveZone: true,
    active: true,
  },
] as const;

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Haversine distance in meters between two geo points. */
export function haversineDistanceMeters(a: GeoPointDTO, b: GeoPointDTO): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(EARTH_RADIUS_METERS * c);
}

/** Deterministic integer hash (FNV-1a 32-bit) for stable public coordinate jitter. */
function stableHash(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Produces a privacy-preserving approximate coordinate for `itemsPublic`.
 * Never exposes `exactGeo` directly. Sensitive zones (e.g. hostels) and
 * high-value items snap to zone center with enlarged radius fuzzing.
 */
export function computeApproxGeo(
  location: CampusLocation,
  itemSeed: string,
  isHighValue: boolean,
): ApproxGeoPointDTO {
  const baseRadius = Math.max(30, location.publicRadiusMeters);
  const radiusMeters =
    location.isSensitiveZone || isHighValue ? Math.max(baseRadius, 90) : baseRadius;

  // Deterministic angle and distance within ~45% of radius so pins stay on campus.
  const h1 = stableHash(`${itemSeed}:angle`);
  const h2 = stableHash(`${itemSeed}:dist`);
  const angle = (h1 / 0xffffffff) * 2 * Math.PI;
  const maxOffset = Math.min(radiusMeters * 0.45, location.isSensitiveZone ? 40 : 25);
  const distMeters = ((h2 / 0xffffffff) * 0.6 + 0.2) * maxOffset;

  const latOffset = (distMeters * Math.cos(angle)) / 111_320;
  const lngScale = Math.max(0.2, Math.cos(toRadians(location.center.lat)));
  const lngOffset = (distMeters * Math.sin(angle)) / (111_320 * lngScale);

  return {
    lat: Number((location.center.lat + latOffset).toFixed(5)),
    lng: Number((location.center.lng + lngOffset).toFixed(5)),
    radiusMeters,
  };
}

export function buildDirectionsUrl(point: GeoPointDTO): string {
  const lat = point.lat.toFixed(6);
  const lng = point.lng.toFixed(6);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function getCampusCenterFromEnv(): { lat: number; lng: number; zoom: number } {
  const rawLat = Number(process.env.NEXT_PUBLIC_CAMPUS_LAT);
  const rawLng = Number(process.env.NEXT_PUBLIC_CAMPUS_LNG);
  const rawZoom = Number(process.env.NEXT_PUBLIC_CAMPUS_DEFAULT_ZOOM);
  return {
    lat: Number.isFinite(rawLat) && rawLat !== 0 ? rawLat : DEFAULT_CAMPUS_CENTER.lat,
    lng: Number.isFinite(rawLng) && rawLng !== 0 ? rawLng : DEFAULT_CAMPUS_CENTER.lng,
    zoom: Number.isFinite(rawZoom) && rawZoom >= 12 && rawZoom <= 20 ? rawZoom : DEFAULT_CAMPUS_CENTER.zoom,
  };
}

export function findCampusLocation(
  locations: readonly CampusLocation[],
  locationId: string,
): CampusLocation | null {
  return locations.find((loc) => loc.id === locationId && loc.active) ?? null;
}

export function isValidGeoPoint(point: GeoPointDTO): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}
