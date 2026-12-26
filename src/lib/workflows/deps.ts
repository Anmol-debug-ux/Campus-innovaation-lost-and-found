import type {
  AbuseReport,
  AdminPermission,
  ApproxGeoPointDTO,
  AuditLogEntry,
  CampusLocation,
  ClaimMessage,
  ClaimRequest,
  ClaimStatus,
  CreateAbuseReportInput,
  CreateClaimInput,
  CreateItemInput,
  HandoverRecord,
  ItemFilterParams,
  ItemStatus,
  MatchCandidate,
  NotificationRecord,
  PaginatedResult,
  PrivateItemDetails,
  PublicItemReport,
  SuspiciousClaimSignal,
  TimeSlot,
  UpdateItemInput,
  UserRole,
} from '@/types';

/**
 * Integration boundary between `feature/lost-found-workflows` (Developer 2) and
 * `feature/backend-core` (Developer 1 / Project Owner).
 *
 * No second Firebase project, Admin SDK instance, or mock auth is created here.
 * Developer 1 wires real Firestore Admin SDK repositories and `requireVerifiedUser`
 * via `configureWorkflowDependencies(...)` during server bootstrap.
 */

export interface WorkflowSessionUser {
  uid: string;
  role: UserRole;
  accountStatus: 'active' | 'pending_verification' | 'pending_otp' | 'disabled' | 'deleted';
  emailVerified: boolean;
  phoneVerified: boolean;
  permissions: readonly AdminPermission[];
  createdAt: string;
  strikeCount: number;
}

export interface StoredHandoverRecord extends HandoverRecord {
  /** Never serialized in API responses; verified server-side only. */
  verificationCodeHash: string;
}

export interface CreateItemTransactionPayload {
  input: CreateItemInput;
  sanitizedDescription: string;
  locationLabel: string;
  approxGeo: ApproxGeoPointDTO;
  approxTimeSlot: TimeSlot;
  keywords: string[];
  reporterUid: string;
  reporterRole: UserRole;
  duplicateOfItemId: string | null;
  status: ItemStatus;
}

export interface WorkflowItemStore {
  listPublic(filters: ItemFilterParams): Promise<PaginatedResult<PublicItemReport>>;
  listAllForInternalMatching(kind?: 'lost' | 'found'): Promise<PublicItemReport[]>;
  getPublicById(itemId: string): Promise<PublicItemReport | null>;
  getPrivateById(itemId: string): Promise<PrivateItemDetails | null>;
  createSplit(payload: CreateItemTransactionPayload): Promise<{
    publicItem: PublicItemReport;
    privateDetails: PrivateItemDetails;
  }>;
  updateSplit(
    itemId: string,
    patch: UpdateItemInput,
    derived: {
      sanitizedDescription?: string;
      locationLabel?: string;
      approxGeo?: ApproxGeoPointDTO;
      keywords?: string[];
      nextStatus?: ItemStatus;
    },
  ): Promise<{
    publicItem: PublicItemReport;
    privateDetails: PrivateItemDetails;
  }>;
  setStatus(itemId: string, nextStatus: ItemStatus): Promise<PublicItemReport>;
  incrementAbuseCount(itemId: string): Promise<number>;
}

export interface WorkflowMatchStore {
  listForItem(itemId: string, kind: 'lost' | 'found'): Promise<MatchCandidate[]>;
  getById(matchId: string): Promise<MatchCandidate | null>;
  upsertMany(candidates: readonly MatchCandidate[]): Promise<void>;
  dismiss(matchId: string): Promise<MatchCandidate>;
}

export interface WorkflowClaimStore {
  create(payload: {
    input: CreateClaimInput;
    claimantUid: string;
    finderUid: string;
    status: ClaimStatus;
    suspicionScore: number;
    suspicionSignals: SuspiciousClaimSignal[];
  }): Promise<ClaimRequest>;
  getById(claimId: string): Promise<ClaimRequest | null>;
  listByClaimant(claimantUid: string, cursor?: string, limit?: number): Promise<PaginatedResult<ClaimRequest>>;
  listByFinder(finderUid: string, cursor?: string, limit?: number): Promise<PaginatedResult<ClaimRequest>>;
  listByItem(itemId: string): Promise<ClaimRequest[]>;
  updateStatus(claimId: string, status: ClaimStatus, reviewNote?: string | null): Promise<ClaimRequest>;
  listMessages(claimId: string, cursor?: string, limit?: number): Promise<PaginatedResult<ClaimMessage>>;
  addMessage(payload: {
    claimId: string;
    senderUid: string;
    senderRoleLabel: 'claimant' | 'finder' | 'admin';
    body: string;
    redacted: boolean;
  }): Promise<ClaimMessage>;
}

export interface WorkflowHandoverStore {
  getByClaimId(claimId: string): Promise<StoredHandoverRecord | null>;
  confirmSide(
    handoverId: string,
    side: 'claimant' | 'custodian',
    confirmedAtIso: string,
    adminWitnessUid?: string | null,
  ): Promise<StoredHandoverRecord>;
}

export interface WorkflowAbuseReportStore {
  create(input: CreateAbuseReportInput, reporterUid: string): Promise<AbuseReport>;
  countOpenAgainstUser(targetUid: string): Promise<number>;
}

export interface WorkflowRateLimiter {
  check(bucket: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; retryAfterSeconds?: number }>;
}

export interface WorkflowBackendDependencies {
  /** Verifies session cookie or Bearer Firebase ID token. Returns null when unauthenticated. */
  getSessionUser(request: Request): Promise<WorkflowSessionUser | null>;
  campusLocations: {
    listActive(): Promise<CampusLocation[]>;
  };
  items: WorkflowItemStore;
  matches: WorkflowMatchStore;
  claims: WorkflowClaimStore;
  handovers: WorkflowHandoverStore;
  abuseReports: WorkflowAbuseReportStore;
  rateLimiter: WorkflowRateLimiter;
  audit?: {
    append(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<void>;
  };
  notifications?: {
    send(payload: Omit<NotificationRecord, 'id' | 'createdAt' | 'read' | 'readAt'>): Promise<void>;
  };
}

export class DependencyUnavailableError extends Error {
  constructor(message = 'Backend core dependencies are not yet wired from feature/backend-core.') {
    super(message);
    this.name = 'DependencyUnavailableError';
  }
}

let configuredDeps: WorkflowBackendDependencies | null = null;

export function configureWorkflowDependencies(deps: WorkflowBackendDependencies | null): void {
  configuredDeps = deps;
}

export function getWorkflowDependencies(): WorkflowBackendDependencies {
  if (!configuredDeps) {
    throw new DependencyUnavailableError();
  }
  return configuredDeps;
}

export function hasAdminPermission(user: WorkflowSessionUser, permission: AdminPermission): boolean {
  if (user.role === 'super_admin') return true;
  if (user.role !== 'admin') return false;
  return user.permissions.includes(permission);
}
