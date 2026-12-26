const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{5,10}/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}/g;
const ROLL_LIKE_REGEX = /\b20\d{2}[A-Z0-9]{4,11}\b/gi;

export interface ScrubResult {
  sanitized: string;
  redacted: boolean;
  reasons: string[];
}

/**
 * Redacts phone numbers, email addresses, and roll-number-like identifiers
 * from public descriptions and pre-approval claim chat messages.
 */
export function scrubSensitiveText(input: string): ScrubResult {
  let sanitized = input;
  const reasons: string[] = [];

  if (EMAIL_REGEX.test(sanitized)) {
    sanitized = sanitized.replace(EMAIL_REGEX, '[redacted-email]');
    reasons.push('email');
  }
  EMAIL_REGEX.lastIndex = 0;

  if (ROLL_LIKE_REGEX.test(sanitized)) {
    sanitized = sanitized.replace(ROLL_LIKE_REGEX, '[redacted-id]');
    reasons.push('roll_number');
  }
  ROLL_LIKE_REGEX.lastIndex = 0;

  sanitized = sanitized.replace(PHONE_REGEX, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length >= 10 && digitsOnly.length <= 15) {
      if (!reasons.includes('phone')) {
        reasons.push('phone');
      }
      return '[redacted-phone]';
    }
    return match;
  });

  return {
    sanitized,
    redacted: reasons.length > 0,
    reasons,
  };
}

const REDACTED_KEYS = /(password|token|secret|otp|pepper|privatekey|apikey|rollnumber|internalemail|phonee164)/i;

/**
 * Deeply redacts secret/PII keys before persisting audit log diff summaries.
 */
export function redactAuditSummary(
  data: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!data) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (REDACTED_KEYS.test(key)) {
      out[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = redactAuditSummary(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}
