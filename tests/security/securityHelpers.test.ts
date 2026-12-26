import { describe, expect, it } from 'vitest';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import {
  buildDirectionsUrl,
  fuzzPublicCoordinates,
  haversineDistanceMeters,
} from '@/server/security/geo';
import { redactAuditSummary, scrubSensitiveText } from '@/server/security/piiScrubber';
import { evaluateSuspiciousClaim } from '@/server/security/suspiciousClaims';
import {
  buildSafeStoragePath,
  detectMagicMime,
  validateUploadMetadata,
  verifyUploadPathMatchesPurpose,
} from '@/server/security/uploadValidation';

describe('upload validation', () => {
  it('blocks SVG, HTML, oversized files, and PDF for public item photos', () => {
    expect(() =>
      validateUploadMetadata({ purpose: 'item_photo', contentType: 'image/svg+xml', sizeBytes: 1000 })
    ).toThrow(/not allowed/i);
    expect(() =>
      validateUploadMetadata({ purpose: 'item_photo', contentType: 'image/jpeg', sizeBytes: 6 * 1024 * 1024 })
    ).toThrow(/size/i);
    expect(() =>
      validateUploadMetadata({ purpose: 'item_photo', contentType: 'application/pdf', sizeBytes: 1000 })
    ).toThrow(/Unsupported/i);
    expect(
      validateUploadMetadata({ purpose: 'claim_evidence', contentType: 'application/pdf', sizeBytes: 5000 })
        .extension
    ).toBe('pdf');
  });

  it('detects magic bytes accurately', () => {
    expect(detectMagicMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(
      'image/jpeg'
    );
    expect(
      detectMagicMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))
    ).toBe('image/png');
    expect(
      detectMagicMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]))
    ).toBe('application/pdf');
    expect(detectMagicMime(new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
  });

  it('builds and verifies safe UUID storage paths', () => {
    const path = buildSafeStoragePath({ purpose: 'item_photo', entityId: 'item_123', extension: 'webp' });
    expect(verifyUploadPathMatchesPurpose(path, 'item_photo')).toBe(true);
    expect(verifyUploadPathMatchesPurpose('public/items/../secret.webp', 'item_photo')).toBe(false);
  });
});

describe('PII scrubbing and audit redaction', () => {
  it('redacts phone numbers, emails, and roll-number patterns', () => {
    const res = scrubSensitiveText(
      'Found by 2023021045, call +91 9876543210 or mail test.user@example.edu!'
    );
    expect(res.redacted).toBe(true);
    expect(res.sanitized).not.toContain('9876543210');
    expect(res.sanitized).not.toContain('test.user@example.edu');
    expect(res.sanitized).not.toContain('2023021045');
  });

  it('deeply redacts sensitive keys from audit summaries', () => {
    const redacted = redactAuditSummary({
      decision: 'approve',
      password: 'should-never-log',
      nested: { otp: '123456', safeField: 'ok' },
    });
    expect(redacted).toEqual({
      decision: 'approve',
      password: '[REDACTED]',
      nested: { otp: '[REDACTED]', safeField: 'ok' },
    });
  });
});

describe('suspicious claim detection', () => {
  it('flags high-risk claims cleanly', () => {
    const res = evaluateSuspiciousClaim({
      accountAgeHours: 2,
      isHighValueItem: true,
      rejectedClaimsLast30Days: 3,
      secondsSinceItemPublished: 20,
      answerReusedAcrossClaims: false,
      strikeCount: 0,
    });
    expect(res.flagged).toBe(true);
    expect(res.score).toBe(70);
    expect(res.signals.length).toBe(3);
  });

  it('keeps normal claims unflagged', () => {
    const res = evaluateSuspiciousClaim({
      accountAgeHours: 720,
      isHighValueItem: false,
      rejectedClaimsLast30Days: 0,
      secondsSinceItemPublished: 3600,
      answerReusedAcrossClaims: false,
      strikeCount: 0,
    });
    expect(res.flagged).toBe(false);
    expect(res.score).toBe(0);
  });
});

describe('geo privacy and distance helpers', () => {
  it('enforces larger fuzzing radius for sensitive hostel zones and high-value items', () => {
    const hostel = DEFAULT_CAMPUS_LOCATIONS.find((l) => l.id === 'hostel-area')!;
    const lib = DEFAULT_CAMPUS_LOCATIONS.find((l) => l.id === 'central-library')!;

    const hostelPin = fuzzPublicCoordinates({ itemId: 'i1', location: hostel, isHighValue: false });
    const highValLib = fuzzPublicCoordinates({ itemId: 'i2', location: lib, isHighValue: true });

    expect(hostelPin.radiusMeters).toBeGreaterThanOrEqual(120);
    expect(highValLib.radiusMeters).toBeGreaterThanOrEqual(75);
    expect(haversineDistanceMeters(hostelPin, hostel.center)).toBeLessThanOrEqual(120);
    expect(buildDirectionsUrl(lib.center)).toContain('https://www.google.com/maps/dir/?api=1&destination=');
  });
});
