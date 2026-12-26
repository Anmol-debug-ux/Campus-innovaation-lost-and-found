import type {
  ClaimRequest,
  ClaimSummaryForParticipant,
  ItemDetailResponse,
  PrivateItemDetails,
  PublicItemReport,
  TimeSlot,
} from '@/types';
import { MAX_KEYWORDS } from './constants';

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
// Matches Indian +91 / 0-prefixed / 10-digit mobile numbers with optional spaces or hyphens.
const PHONE_PATTERN = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?0?\d{2,4}\)?[\s.-]?)?[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}\b|\b(?:\+91[\s.-]?)?[6-9]\d{9}\b/g;
// Matches common 8-12 digit campus roll numbers embedded in free text.
const ROLL_NUMBER_PATTERN = /\b20\d{2}[0-9A-Z]{4,10}\b/gi;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'in',
  'is', 'it', 'its', 'near', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'were',
  'with', 'found', 'lost', 'item', 'please', 'help', 'very', 'some', 'around',
]);

export interface RedactionResult {
  text: string;
  redacted: boolean;
  reasons: ('email' | 'phone' | 'roll_number')[];
}

/** Redacts email addresses and phone numbers (e.g., pre-approval claim chat). */
export function redactContactInfo(input: string): RedactionResult {
  const reasons: ('email' | 'phone' | 'roll_number')[] = [];
  let text = input;

  if (EMAIL_PATTERN.test(text)) {
    reasons.push('email');
  }
  EMAIL_PATTERN.lastIndex = 0;
  text = text.replace(EMAIL_PATTERN, '[redacted email]');

  if (PHONE_PATTERN.test(text)) {
    reasons.push('phone');
  }
  PHONE_PATTERN.lastIndex = 0;
  text = text.replace(PHONE_PATTERN, '[redacted phone]');

  return {
    text,
    redacted: reasons.length > 0,
    reasons,
  };
}

/** Scrubs contact info and likely roll numbers from public-facing descriptions. */
export function sanitizePublicDescription(input: string): RedactionResult {
  const base = redactContactInfo(input);
  let text = base.text;
  const reasons = [...base.reasons];

  if (ROLL_NUMBER_PATTERN.test(text)) {
    reasons.push('roll_number');
  }
  ROLL_NUMBER_PATTERN.lastIndex = 0;
  text = text.replace(ROLL_NUMBER_PATTERN, '[redacted id]');

  return {
    text: text.replace(/\s{2,}/g, ' ').trim(),
    redacted: reasons.length > 0,
    reasons,
  };
}

/** Detects likely PII in text before submission so forms can warn users inline. */
export function detectPublicPiiWarnings(input: string): string[] {
  const warnings: string[] = [];
  EMAIL_PATTERN.lastIndex = 0;
  PHONE_PATTERN.lastIndex = 0;
  ROLL_NUMBER_PATTERN.lastIndex = 0;

  if (EMAIL_PATTERN.test(input)) {
    warnings.push('Remove email addresses from the public description.');
  }
  if (PHONE_PATTERN.test(input)) {
    warnings.push('Remove phone numbers from the public description.');
  }
  if (ROLL_NUMBER_PATTERN.test(input)) {
    warnings.push('Remove roll numbers or ID numbers from the public description.');
  }
  return warnings;
}

/** Tokenizes text into normalized lowercase words without punctuation or stopwords. */
export function normalizeTokens(text: string, removeStopWords = true): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);

  if (!removeStopWords) {
    return cleaned;
  }
  return cleaned.filter((token) => !STOP_WORDS.has(token));
}

/** Builds bounded search keywords for `itemsPublic.keywords`. */
export function buildSearchKeywords(parts: readonly (string | undefined)[]): string[] {
  const unique = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    for (const token of normalizeTokens(part, true)) {
      unique.add(token);
      if (unique.size >= MAX_KEYWORDS) {
        return [...unique];
      }
    }
  }
  return [...unique];
}

/** Rounds exact HH:mm time into a coarse privacy-safe time slot. */
export function toApproxTimeSlot(exactTime?: string | null): TimeSlot {
  if (!exactTime) return 'unknown';
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(exactTime.trim());
  if (!match) return 'unknown';
  const hour = Number(match[1]);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/** Builds `ItemDetailResponse` strictly guarding `privateDetails`. */
export function buildItemDetailResponse(
  item: PublicItemReport,
  privateDetails: PrivateItemDetails | null,
  viewerUid: string | null,
  viewerIsAdmin: boolean,
): ItemDetailResponse {
  const isOwner = Boolean(viewerUid && privateDetails && privateDetails.reporterUid === viewerUid);
  const canViewPrivate = Boolean(privateDetails && (isOwner || viewerIsAdmin));
  return {
    item,
    ...(canViewPrivate && privateDetails ? { privateDetails } : {}),
    isOwner,
  };
}

/** Redacted view of a claim shown to the finder/custodian (never exposes claimant proof). */
export function toClaimSummaryForParticipant(claim: ClaimRequest): ClaimSummaryForParticipant {
  return {
    id: claim.id,
    itemId: claim.itemId,
    status: claim.status,
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
  };
}
