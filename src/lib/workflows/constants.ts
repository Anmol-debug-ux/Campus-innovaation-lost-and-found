import { ITEM_CATEGORIES, type AbuseReason, type CustodyType, type ItemCategory } from '@/types';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB (matches docs/SECURITY_RULES.md)
export const MAX_ITEM_PHOTOS = 5;
export const MAX_CLAIM_EVIDENCE = 5;
export const MAX_KEYWORDS = 30;
export const MAX_PAGE_LIMIT = 50;
export const DEFAULT_PAGE_LIMIT = 20;

export const ALLOWED_ITEM_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ALLOWED_CLAIM_EVIDENCE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const ALLOWED_ITEM_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const ALLOWED_CLAIM_EVIDENCE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'pdf'] as const;

export const CUSTODY_TYPES: readonly CustodyType[] = [
  'with_finder',
  'department_office',
  'security_desk',
  'lost_found_office',
] as const;

export const CUSTODY_LABELS: Record<CustodyType, string> = {
  with_finder: 'With Finder (awaiting handover)',
  department_office: 'Department Office',
  security_desk: 'Campus Security Desk',
  lost_found_office: 'Lost & Found Office',
};

export const ABUSE_REASONS: readonly AbuseReason[] = [
  'spam',
  'fake_listing',
  'harassment',
  'privacy_leak',
  'suspicious_claim',
  'inappropriate_content',
  'other',
] as const;

export const ABUSE_REASON_LABELS: Record<AbuseReason, string> = {
  spam: 'Spam or repeated junk post',
  fake_listing: 'Fake or misleading listing',
  harassment: 'Harassment or abusive language',
  privacy_leak: 'Exposes private contact or personal info',
  suspicious_claim: 'Suspicious or fraudulent claim attempt',
  inappropriate_content: 'Inappropriate content',
  other: 'Other concern',
};

export const DEFAULT_OWNERSHIP_PROMPTS: readonly string[] = [
  'Describe any unique mark, scratch, sticker, or distinguishing feature not visible publicly.',
  'What contents, accessories, or attachments were with the item?',
  'When and under what circumstances did you last see or misplace it?',
] as const;

export const COMPATIBLE_CATEGORY_GROUPS: readonly (readonly ItemCategory[])[] = [
  ['ID & Cards', 'Bags & Wallets'],
  ['Electronics', 'Bags & Wallets'],
] as const;

export const ITEM_CATEGORY_LIST: readonly ItemCategory[] = ITEM_CATEGORIES;

export const DUPLICATE_SIMILARITY_THRESHOLD = 55;
export const SUSPICIOUS_CLAIM_FLAG_THRESHOLD = 40;
export const ABUSE_REPORTS_PER_HOUR_LIMIT = 5;
export const ITEMS_PER_HOUR_LIMIT = 10;
export const CLAIMS_PER_HOUR_LIMIT = 10;
export const MESSAGES_PER_MINUTE_LIMIT = 15;

export const MATCHING_ENGINE_VERSION = 'workflow-rule-v1';

/** Configurable MMMUT Gorakhpur defaults (override via env / Developer 1 campus config). */
export const DEFAULT_CAMPUS_CENTER = {
  lat: 26.7306,
  lng: 83.4333,
  zoom: 16,
  name: 'Madan Mohan Malaviya University of Technology, Gorakhpur',
} as const;
