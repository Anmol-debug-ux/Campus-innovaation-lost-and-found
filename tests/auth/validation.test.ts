import { describe, expect, it } from 'vitest';
import {
  adminClaimDecisionSchema,
  createItemSchema,
  studentRegisterRequestSchema,
  updateProfileSchema,
  visitorRegisterSchema,
} from '@/lib/validation/schemas';

describe('Zod validation schemas', () => {
  it('rejects role/permission spoofing on profile updates (.strict())', () => {
    const attempt = updateProfileSchema.safeParse({
      displayName: 'Anmol',
      role: 'super_admin',
    });
    expect(attempt.success).toBe(false);
  });

  it('accepts valid notification preference updates', () => {
    const ok = updateProfileSchema.safeParse({
      displayName: 'Anmol',
      notificationPrefs: { push: true },
    });
    expect(ok.success).toBe(true);
  });

  it('enforces strong password and E.164 phone for student registration', () => {
    expect(
      studentRegisterRequestSchema.safeParse({
        rollNumber: '2023021045',
        fullName: 'Test Student',
        department: 'CSE',
        batchYear: 2023,
        phoneE164: '9876543210',
        password: 'Password1',
      }).success
    ).toBe(false);

    expect(
      studentRegisterRequestSchema.safeParse({
        rollNumber: '2023021045',
        fullName: 'Test Student',
        department: 'CSE',
        batchYear: 2023,
        phoneE164: '+919876543210',
        password: 'Password1',
      }).success
    ).toBe(true);
  });

  it('lowercases visitor emails and rejects weak passwords', () => {
    const parsed = visitorRegisterSchema.parse({
      email: 'USER@Example.COM',
      password: 'Password1',
      displayName: 'Campus Visitor',
    });
    expect(parsed.email).toBe('user@example.com');
    expect(
      visitorRegisterSchema.safeParse({
        email: 'user@example.com',
        password: 'passwordonly',
        displayName: 'Visitor',
      }).success
    ).toBe(false);
  });

  it('validates item reports and admin claim decisions', () => {
    expect(
      createItemSchema.safeParse({
        kind: 'found',
        name: 'Casio FX-991EX Calculator',
        category: 'Electronics',
        publicDescription: 'Scientific calculator found on reading table.',
        campusLocationId: 'central-library',
        eventDate: '2026-12-24',
        identifyingDetails: 'Cracked corner and name initials under battery cover.',
      }).success
    ).toBe(true);

    expect(
      adminClaimDecisionSchema.safeParse({
        decision: 'approve',
        handover: {
          meetingSpotLabel: 'Main Gate Security Desk',
          meetingGeo: { lat: 26.7289, lng: 83.4326 },
          scheduledWindowStart: '2026-12-27T10:00:00Z',
          scheduledWindowEnd: '2026-12-27T12:00:00Z',
        },
      }).success
    ).toBe(true);
  });
});
