import { describe, expect, it } from 'vitest';
import {
  buildSyntheticStudentEmail,
  getPhoneLast4,
  hashIpAddress,
  hashRollNumber,
  maskRollNumber,
  normalizeRollNumber,
  validateRollNumber,
} from '@/server/security/rollNumber';

describe('rollNumber security helpers', () => {
  it('normalizes whitespace, dashes, and casing', () => {
    expect(normalizeRollNumber('  2023-021 045  ')).toBe('2023021045');
    expect(normalizeRollNumber('cse-2024 01')).toBe('CSE202401');
  });

  it('validates normalized roll numbers against configurable regex', () => {
    expect(validateRollNumber(' 2023-021-045 ', '^[A-Z0-9]{6,15}$')).toBe('2023021045');
    expect(() => validateRollNumber('ab', '^[A-Z0-9]{6,15}$')).toThrowError(
      /Roll number format is invalid/
    );
    expect(() => validateRollNumber('2023!@#001', '^[A-Z0-9]{6,15}$')).toThrow();
  });

  it('produces stable HMAC digests that differ across inputs and secrets', () => {
    const a1 = hashRollNumber('2023021045', 'secret-one');
    const a2 = hashRollNumber('2023021045', 'secret-one');
    const b = hashRollNumber('2023021046', 'secret-one');
    const c = hashRollNumber('2023021045', 'secret-two');

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(a1).not.toBe(c);
    expect(a1).not.toContain('2023021045');
  });

  it('masks roll numbers, phones, and IP addresses cleanly', () => {
    expect(maskRollNumber('2023021045')).toBe('2023***045');
    expect(maskRollNumber('ABC123')).toBe('AB***23');
    expect(maskRollNumber('123')).toBe('***');
    expect(getPhoneLast4('+919876543210')).toBe('3210');
    expect(getPhoneLast4(null)).toBeNull();
    expect(hashIpAddress('203.0.113.10', 'secret-one')).toHaveLength(32);
  });

  it('builds synthetic non-routable emails without leaking raw roll number', () => {
    const digest = hashRollNumber('2023021045', 'secret-one');
    const email = buildSyntheticStudentEmail(digest, 'students.lostlink.internal');
    expect(email).toMatch(/^s_[a-f0-9]{24}@students\.lostlink\.internal$/);
    expect(email).not.toContain('2023021045');
  });
});
