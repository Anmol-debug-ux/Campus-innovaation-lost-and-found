import crypto from 'node:crypto';
import type { ApproxGeoPointDTO, CampusLocation, GeoPointDTO } from '@/types';

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two coordinates.
 */
export function haversineDistanceMeters(a: GeoPointDTO, b: GeoPointDTO): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Deterministically fuzzes public item coordinates around the campus zone centroid
 * so exact locations of valuables or residential hostel rooms are never published.
 */
export function fuzzPublicCoordinates(params: {
  itemId: string;
  location: CampusLocation;
  isHighValue: boolean;
}): ApproxGeoPointDTO {
  const baseRadius = params.location.publicRadiusMeters;
  const effectiveRadius = params.location.isSensitiveZone
    ? Math.max(baseRadius, 120)
    : params.isHighValue
      ? Math.max(baseRadius, 75)
      : Math.max(baseRadius, 40);

  const digest = crypto.createHash('sha256').update(params.itemId).digest();
  const angleRad = ((digest[0] ?? 0) / 255) * 2 * Math.PI;
  const distanceMeters = ((digest[1] ?? 0) / 255) * (effectiveRadius * 0.45);

  const latOffset = (distanceMeters * Math.cos(angleRad)) / 111_320;
  const lngScale = Math.max(0.1, Math.cos(toRadians(params.location.center.lat)));
  const lngOffset = (distanceMeters * Math.sin(angleRad)) / (111_320 * lngScale);

  return {
    lat: Number((params.location.center.lat + latOffset).toFixed(6)),
    lng: Number((params.location.center.lng + lngOffset).toFixed(6)),
    radiusMeters: effectiveRadius,
  };
}

/**
 * Builds a safe Google Maps Directions URL strictly for staffed handover meeting spots.
 */
export function buildDirectionsUrl(destination: GeoPointDTO): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`;
}
