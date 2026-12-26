import type { CampusLocation, GeoPointDTO } from '@/types';

/**
 * Verified approximate center of Madan Mohan Malaviya University of Technology (MMMUT),
 * Gorakhpur, Uttar Pradesh, India. Individual zone coordinates below are approximate
 * public centroids around campus and should be refined via Firestore `campusLocations`.
 */
export const DEFAULT_CAMPUS_CENTER: GeoPointDTO = {
  lat: 26.7306,
  lng: 83.4333,
};

export const DEFAULT_CAMPUS_LOCATIONS: readonly CampusLocation[] = [
  {
    id: 'main-gate',
    name: 'Main Gate & Security Desk',
    shortCode: 'GATE',
    kind: 'security',
    center: { lat: 26.7289, lng: 83.4326 },
    publicRadiusMeters: 40,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'central-library',
    name: 'Central Library',
    shortCode: 'LIB',
    kind: 'library',
    center: { lat: 26.7312, lng: 83.4331 },
    publicRadiusMeters: 45,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'cse-department',
    name: 'CSE Department',
    shortCode: 'CSE',
    kind: 'academic',
    center: { lat: 26.7315, lng: 83.4342 },
    publicRadiusMeters: 50,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'admin-block',
    name: 'Administrative Block',
    shortCode: 'ADMIN',
    kind: 'admin',
    center: { lat: 26.7306, lng: 83.4333 },
    publicRadiusMeters: 45,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'cafeteria',
    name: 'Campus Cafeteria',
    shortCode: 'CAFE',
    kind: 'dining',
    center: { lat: 26.7301, lng: 83.4345 },
    publicRadiusMeters: 50,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'sports-ground',
    name: 'Sports Ground & Pavilion',
    shortCode: 'SPORT',
    kind: 'sports',
    center: { lat: 26.7294, lng: 83.4348 },
    publicRadiusMeters: 80,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'hostel-area',
    name: 'Hostel Zone (Approximate)',
    shortCode: 'HSTL',
    kind: 'hostel',
    center: { lat: 26.7322, lng: 83.4316 },
    publicRadiusMeters: 120,
    isStaffedHandoverSpot: false,
    isSensitiveZone: true,
    active: true,
  },
];

export function findDefaultCampusLocation(id: string): CampusLocation | undefined {
  return DEFAULT_CAMPUS_LOCATIONS.find((loc) => loc.id === id);
}
