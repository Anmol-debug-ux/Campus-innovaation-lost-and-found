import { describe, expect, it } from 'vitest';
import {
  extractRawQrToken,
  generateHandoverQrToken,
  hashHandoverQrToken,
  QR_PREFIX,
  validateQrTokenState,
  type QrTokenRecord,
} from '@/server/security/qrHandover';

describe('Cryptographic single-use QR handover security', () => {
  it('mints opaque 256-bit tokens with zero PII and 10-minute expiry', () => {
    const now = 1_700_000_000_000;
    const t1 = generateHandoverQrToken(now);
    const t2 = generateHandoverQrToken(now);

    expect(t1.qrPayload.startsWith(QR_PREFIX)).toBe(true);
    expect(t1.rawToken).not.toBe(t2.rawToken);
    expect(t1.tokenHash).toBe(hashHandoverQrToken(t1.rawToken));
    expect(t1.expiresAtMs - now).toBe(10 * 60 * 1000);
    expect(extractRawQrToken(t1.qrPayload)).toBe(t1.rawToken);
    expect(extractRawQrToken('bad-short')).toBeNull();
  });

  it('rejects missing, used, revoked, expired, and wrong-finder tokens', () => {
    const now = 1_700_000_000_000;
    const base: QrTokenRecord = {
      tokenHash: 'abc',
      claimId: 'c1',
      itemId: 'i1',
      claimantUid: 'owner-1',
      finderUid: 'finder-1',
      status: 'active',
      expiresAtMs: now + 60_000,
      expiresAt: new Date(now + 60_000).toISOString(),
      createdAt: new Date(now).toISOString(),
    };

    expect(validateQrTokenState(null, 'finder-1', now).valid).toBe(false);
    expect(validateQrTokenState({ ...base, status: 'used' }, 'finder-1', now)).toMatchObject({
      valid: false,
      code: 'ALREADY_USED',
    });
    expect(validateQrTokenState({ ...base, status: 'revoked' }, 'finder-1', now)).toMatchObject({
      valid: false,
      code: 'REVOKED',
    });
    expect(validateQrTokenState({ ...base, expiresAtMs: now - 1 }, 'finder-1', now)).toMatchObject({
      valid: false,
      code: 'EXPIRED',
    });
    expect(validateQrTokenState(base, 'wrong-finder', now)).toMatchObject({
      valid: false,
      code: 'WRONG_FINDER',
    });
    expect(validateQrTokenState(base, 'finder-1', now)).toEqual({ valid: true });
  });
});
