import type { ApproxGeoPointDTO, AuditMetadata, GeoPointDTO, TimestampISO } from './common';
import type { UserRole } from './auth';

export type ItemKind = 'lost' | 'found';

export const ITEM_CATEGORIES = [
  'Electronics',
  'ID & Cards',
  'Books & Notes',
  'Bags & Wallets',
  'Keys',
  'Clothing & Accessories',
  'Water Bottles & Essentials',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export type ItemStatus =
  | 'pending_review'
  | 'approved'
  | 'matched'
  | 'claim_pending'
  | 'handover_pending'
  | 'claimed'
  | 'returned'
  | 'rejected'
  | 'flagged'
  | 'archived';

export const PUBLIC_VISIBLE_STATUSES: readonly ItemStatus[] = [
  'approved',
  'matched',
  'claim_pending',
  'handover_pending',
  'claimed',
  'returned',
] as const;

export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'night' | 'unknown';

export type CustodyType =
  | 'with_finder'
  | 'department_office'
  | 'security_desk'
  | 'lost_found_office';

export type ContactPreference = 'in_app' | 'email' | 'phone';

export type ItemCondition = 'new' | 'good' | 'fair' | 'damaged';

export interface ItemPhoto {
  url: string;
  storagePath: string;
  width?: number;
  height?: number;
  alt: string;
}

export interface ItemAttributes {
  color?: string;
  brand?: string;
  material?: string;
}

/** Public-facing projection stored in `itemsPublic/{id}`. Strictly PII-free. */
export interface PublicItemReport extends AuditMetadata {
  id: string;
  reportCode?: string;
  kind: ItemKind;
  name: string;
  category: ItemCategory;
  publicDescription: string;
  photoUrls: ItemPhoto[];
  campusLocationId: string;
  locationLabel: string;
  approxGeo: ApproxGeoPointDTO;
  eventDate: string; // YYYY-MM-DD
  approxTimeSlot: TimeSlot;
  attributes: ItemAttributes;
  condition?: ItemCondition | null;
  status: ItemStatus;
  isHighValue: boolean;
  hasVerificationQuestion?: boolean;
  returnedAt?: TimestampISO | null;
  resolvedByFoundItemId?: string | null;
  approvedAt: TimestampISO | null;
}

/** Restricted private record stored in `itemsPrivate/{id}`. Never exposed publicly. */
export interface PrivateItemDetails {
  itemId: string;
  reportCode?: string;
  reporterUid: string;
  reporterRole: UserRole;
  exactGeo: GeoPointDTO | null;
  identifyingDetails: string;
  verificationPrompts: string[];
  verificationVersion?: number;
  duplicateWarnings?: DuplicateCandidate[];
  custodyType: CustodyType | null;
  custodyLocationNote: string | null;
  contactPreference: ContactPreference;
  eventTimeExact: string | null; // HH:mm
  duplicateOfItemId: string | null;
  moderationNote: string | null;
  reviewedByUid: string | null;
  abuseReportCount: number;
}

export interface ItemDetailResponse {
  item: PublicItemReport;
  privateDetails?: PrivateItemDetails;
  isOwner: boolean;
}

export interface CreateItemInput {
  kind: ItemKind;
  name: string;
  category: ItemCategory;
  publicDescription: string;
  photos?: ItemPhoto[];
  campusLocationId: string;
  exactGeo?: GeoPointDTO | null;
  eventDate: string;
  eventTimeExact?: string | null;
  attributes?: ItemAttributes;
  condition?: ItemCondition | null;
  isHighValue?: boolean;
  identifyingDetails: string;
  verificationPrompts?: string[];
  verificationQuestion?: string;
  verificationAnswer?: string;
  duplicateWarnings?: DuplicateCandidate[];
  custodyType?: CustodyType | null;
  custodyLocationNote?: string | null;
  contactPreference?: ContactPreference;
}

export interface UpdateItemInput {
  name?: string;
  category?: ItemCategory;
  publicDescription?: string;
  photos?: ItemPhoto[];
  campusLocationId?: string;
  eventDate?: string;
  attributes?: ItemAttributes;
  condition?: ItemCondition | null;
  identifyingDetails?: string;
  verificationPrompts?: string[];
  custodyType?: CustodyType | null;
  custodyLocationNote?: string | null;
}

export interface ItemFilterParams {
  q?: string;
  kind?: ItemKind;
  category?: ItemCategory;
  locationId?: string;
  status?: ItemStatus;
  from?: string;
  to?: string;
  sort?: 'newest' | 'oldest';
  cursor?: string;
  limit?: number;
}

export interface DuplicateCandidate {
  itemId: string;
  name: string;
  category: ItemCategory;
  locationLabel: string;
  eventDate: string;
  similarity: number; // 0-100
  reason: string;
}

export type CampusLocationKind =
  | 'academic'
  | 'library'
  | 'hostel'
  | 'gate'
  | 'dining'
  | 'sports'
  | 'security'
  | 'admin'
  | 'other';

export interface CampusLocation {
  id: string;
  name: string;
  shortCode: string;
  kind: CampusLocationKind;
  center: GeoPointDTO;
  publicRadiusMeters: number;
  isStaffedHandoverSpot: boolean;
  isSensitiveZone: boolean;
  polygon?: GeoPointDTO[];
  model3dUrl?: string | null;
  active: boolean;
}
