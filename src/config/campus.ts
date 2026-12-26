import type { CampusLocation, GeoPointDTO } from '@/types';

/**
 * Approximate center of Madan Mohan Malaviya University of Technology (MMMUT),
 * Gorakhpur, Uttar Pradesh, India (retained strictly for backend Haversine matching).
 */
export const DEFAULT_CAMPUS_CENTER: GeoPointDTO = {
  lat: 26.7306,
  lng: 83.4333,
};

/**
 * Schematic SVG layout coordinates on a 1000x620 illustrative canvas.
 * Approximate illustrative positioning — NOT a geographically accurate navigation map.
 */
export interface SchematicZoneLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  labelShort: string;
}

export const SCHEMATIC_ZONE_LAYOUT: Record<string, SchematicZoneLayout> = {
  'girls-hostel': { x: 70, y: 80, w: 175, h: 105, labelShort: 'Girls Hostel' },
  'boys-hostel': { x: 755, y: 80, w: 175, h: 105, labelShort: 'Boys Hostel' },
  'playground': { x: 690, y: 240, w: 240, h: 165, labelShort: 'Playground' },
  'central-library': { x: 300, y: 110, w: 180, h: 100, labelShort: 'Central Library' },
  'auditorium': { x: 520, y: 105, w: 170, h: 100, labelShort: 'Auditorium' },
  'academic-blocks': { x: 280, y: 260, w: 230, h: 120, labelShort: 'Academic Blocks' },
  'workshop-area': { x: 65, y: 260, w: 165, h: 125, labelShort: 'Workshop Area' },
  'canteen': { x: 535, y: 285, w: 120, h: 85, labelShort: 'Canteen' },
  'admin-block': { x: 330, y: 425, w: 205, h: 90, labelShort: 'Admin Building' },
  'main-gate': { x: 390, y: 535, w: 220, h: 55, labelShort: 'Main Gate' },
};

export const DEFAULT_CAMPUS_LOCATIONS: readonly CampusLocation[] = [
  {
    id: 'main-gate',
    name: 'Main Gate',
    shortCode: 'GATE',
    kind: 'security',
    center: { lat: 26.7289, lng: 83.4326 },
    publicRadiusMeters: 40,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'academic-blocks',
    name: 'Academic Blocks',
    shortCode: 'ACAD',
    kind: 'academic',
    center: { lat: 26.7315, lng: 83.4342 },
    publicRadiusMeters: 60,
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
    id: 'admin-block',
    name: 'Administrative Building',
    shortCode: 'ADMIN',
    kind: 'admin',
    center: { lat: 26.7306, lng: 83.4333 },
    publicRadiusMeters: 45,
    isStaffedHandoverSpot: true,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'canteen',
    name: 'Canteen',
    shortCode: 'CANT',
    kind: 'dining',
    center: { lat: 26.7301, lng: 83.4345 },
    publicRadiusMeters: 50,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'boys-hostel',
    name: 'Boys Hostel',
    shortCode: 'BHST',
    kind: 'hostel',
    center: { lat: 26.7322, lng: 83.4316 },
    publicRadiusMeters: 120,
    isStaffedHandoverSpot: false,
    isSensitiveZone: true,
    active: true,
  },
  {
    id: 'girls-hostel',
    name: 'Girls Hostel',
    shortCode: 'GHST',
    kind: 'hostel',
    center: { lat: 26.7324, lng: 83.4328 },
    publicRadiusMeters: 120,
    isStaffedHandoverSpot: false,
    isSensitiveZone: true,
    active: true,
  },
  {
    id: 'playground',
    name: 'Playground',
    shortCode: 'PLAY',
    kind: 'sports',
    center: { lat: 26.7294, lng: 83.4348 },
    publicRadiusMeters: 85,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'auditorium',
    name: 'Auditorium',
    shortCode: 'AUDI',
    kind: 'other',
    center: { lat: 26.7311, lng: 83.4339 },
    publicRadiusMeters: 50,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
  {
    id: 'workshop-area',
    name: 'Workshop Area',
    shortCode: 'WKSP',
    kind: 'academic',
    center: { lat: 26.7308, lng: 83.4323 },
    publicRadiusMeters: 55,
    isStaffedHandoverSpot: false,
    isSensitiveZone: false,
    active: true,
  },
];

const LEGACY_LOCATION_ALIASES: Record<string, string> = {
  'cse-department': 'academic-blocks',
  cafeteria: 'canteen',
  'sports-ground': 'playground',
  'hostel-area': 'boys-hostel',
};

export function resolveCampusLocationId(id: string): string {
  return LEGACY_LOCATION_ALIASES[id] ?? id;
}

export function findDefaultCampusLocation(id: string): CampusLocation | undefined {
  const canonical = resolveCampusLocationId(id);
  return DEFAULT_CAMPUS_LOCATIONS.find((loc) => loc.id === canonical);
}
