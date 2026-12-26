export * from './common';
export * from './auth';
export * from './item';
export * from './claim';
export * from './match';
export * from './notification';
export * from './audit';

import type { PaginatedResult } from './common';
import type {
  CreateItemInput,
  ItemFilterParams,
  PrivateItemDetails,
  PublicItemReport,
  UpdateItemInput,
} from './item';
import type {
  ClaimRequest,
  CreateClaimInput,
  HandoverRecord,
} from './claim';
import type { MatchCandidate } from './match';
import type { NotificationRecord } from './notification';
import type { AuditFilterParams, AuditLogEntry } from './audit';

/** Async repository contracts shared between backend-core and lost-found-workflows. */

export interface ItemRepository {
  listPublic(filters: ItemFilterParams): Promise<PaginatedResult<PublicItemReport>>;
  getPublicById(itemId: string): Promise<PublicItemReport | null>;
  getPrivateById(itemId: string): Promise<PrivateItemDetails | null>;
  create(input: CreateItemInput, reporterUid: string): Promise<PublicItemReport>;
  update(itemId: string, patch: UpdateItemInput): Promise<PublicItemReport>;
}

export interface ClaimRepository {
  create(input: CreateClaimInput, claimantUid: string): Promise<ClaimRequest>;
  getById(claimId: string): Promise<ClaimRequest | null>;
  listByClaimant(claimantUid: string, cursor?: string): Promise<PaginatedResult<ClaimRequest>>;
  listByItem(itemId: string, cursor?: string): Promise<PaginatedResult<ClaimRequest>>;
  getHandoverByClaim(claimId: string): Promise<HandoverRecord | null>;
}

export interface MatchRepository {
  listForItem(itemId: string, kind: 'lost' | 'found'): Promise<MatchCandidate[]>;
  dismiss(matchId: string): Promise<void>;
}

export interface NotificationRepository {
  listForUser(
    recipientUid: string,
    options?: { unreadOnly?: boolean; cursor?: string; limit?: number }
  ): Promise<PaginatedResult<NotificationRecord>>;
  markRead(notificationId: string, recipientUid: string): Promise<void>;
}

export interface AuditRepository {
  append(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<AuditLogEntry>;
  query(filters: AuditFilterParams): Promise<PaginatedResult<AuditLogEntry>>;
}
