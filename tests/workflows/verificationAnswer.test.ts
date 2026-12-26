import { describe, expect, it } from 'vitest';
import {
  evaluateVerificationAttempts,
  generateReportCode,
  hashVerificationAnswer,
  MAX_VERIFICATION_ATTEMPTS,
  normalizeVerificationAnswer,
  validateVerificationQA,
  VERIFICATION_LOCK_MS,
  verifyVerificationAnswer,
} from '@/server/security/verificationAnswer';

describe('Finder Q&A verification security', () => {
  it('generates unique LL-YYYY-XXXXXX report codes', () => {
    const c1 = generateReportCode(new Date('2026-12-26T00:00:00Z'));
    const c2 = generateReportCode(new Date('2026-12-26T00:00:00Z'));
    expect(c1).toMatch(/^LL-2026-[A-F0-9]{6}$/);
    expect(c1).not.toBe(c2);
  });

  it('normalizes case, extra whitespace, and surrounding punctuation', () => {
    expect(normalizeVerificationAnswer('  Batman!! ')).toBe('batman');
    expect(normalizeVerificationAnswer('Blue   Casio   Cover.')).toBe('blue casio cover');
  });

  it('validates meaningful question and answer lengths', () => {
    expect(() => validateVerificationQA('Short?', 'ok')).toThrow();
    expect(() => validateVerificationQA('What sticker is on the back?', 'a')).toThrow();
    expect(() => validateVerificationQA('What sticker is on the back?', 'x'.repeat(105))).toThrow();
    const ok = validateVerificationQA('  What sticker is on the back?  ', '  Batman! ');
    expect(ok.question).toBe('What sticker is on the back?');
    expect(ok.normalizedAnswer).toBe('batman');
  });

  it('hashes with per-item salt and verifies in constant time without revealing closeness', () => {
    const h1 = hashVerificationAnswer('batman', undefined, 'test-pepper');
    const h2 = hashVerificationAnswer('batman', undefined, 'test-pepper');
    expect(h1.salt).not.toBe(h2.salt);
    expect(h1.hash).not.toBe(h2.hash);
    expect(h1.hash).not.toContain('batman');

    expect(verifyVerificationAnswer('  BATMAN! ', h1.salt, h1.hash, 'test-pepper')).toBe(true);
    expect(verifyVerificationAnswer('batma', h1.salt, h1.hash, 'test-pepper')).toBe(false);
    expect(verifyVerificationAnswer('robin', h1.salt, h1.hash, 'test-pepper')).toBe(false);
  });

  it('locks after 3 failed attempts and resets cleanly once lock expires', () => {
    const now = 1_000_000;
    const fresh = evaluateVerificationAttempts(null, now);
    expect(fresh.attemptsRemaining).toBe(MAX_VERIFICATION_ATTEMPTS);
    expect(fresh.isLocked).toBe(false);

    const locked = evaluateVerificationAttempts(
      { attemptsUsed: 3, lockedUntilMs: now + VERIFICATION_LOCK_MS },
      now + 1000
    );
    expect(locked.isLocked).toBe(true);
    expect(locked.attemptsRemaining).toBe(0);

    const unlocked = evaluateVerificationAttempts(
      { attemptsUsed: 3, lockedUntilMs: now + 500 },
      now + 1000
    );
    expect(unlocked.isLocked).toBe(false);
    expect(unlocked.attemptsUsed).toBe(0);
    expect(unlocked.attemptsRemaining).toBe(3);
  });
});
