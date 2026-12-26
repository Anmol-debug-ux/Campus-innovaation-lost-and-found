import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMPUS_LOCATIONS,
  SCHEMATIC_ZONE_LAYOUT,
  findDefaultCampusLocation,
  resolveCampusLocationId,
} from '@/config/campus';

const REQUIRED_LABELS = [
  'Main Gate',
  'Academic Blocks',
  'Central Library',
  'Administrative Building',
  'Canteen',
  'Boys Hostel',
  'Girls Hostel',
  'Playground',
  'Auditorium',
  'Workshop Area',
];

describe('LostLink schematic campus map data', () => {
  it('includes all 10 required MMMUT Gorakhpur locations with schematic layout coordinates', () => {
    const names = DEFAULT_CAMPUS_LOCATIONS.map((l) => l.name);
    for (const label of REQUIRED_LABELS) {
      expect(names).toContain(label);
    }

    for (const loc of DEFAULT_CAMPUS_LOCATIONS) {
      const box = SCHEMATIC_ZONE_LAYOUT[loc.id];
      expect(box).toBeDefined();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.w).toBeLessThanOrEqual(1000);
      expect(box!.y + box!.h).toBeLessThanOrEqual(620);
    }
  });

  it('resolves legacy location IDs to canonical schematic zones', () => {
    expect(resolveCampusLocationId('cse-department')).toBe('academic-blocks');
    expect(resolveCampusLocationId('cafeteria')).toBe('canteen');
    expect(resolveCampusLocationId('sports-ground')).toBe('playground');
    expect(resolveCampusLocationId('hostel-area')).toBe('boys-hostel');
    expect(findDefaultCampusLocation('cafeteria')?.name).toBe('Canteen');
  });

  it('marks hostel zones as sensitive for wider public privacy fuzzing', () => {
    expect(findDefaultCampusLocation('boys-hostel')?.isSensitiveZone).toBe(true);
    expect(findDefaultCampusLocation('girls-hostel')?.isSensitiveZone).toBe(true);
    expect(findDefaultCampusLocation('main-gate')?.isStaffedHandoverSpot).toBe(true);
  });
});
