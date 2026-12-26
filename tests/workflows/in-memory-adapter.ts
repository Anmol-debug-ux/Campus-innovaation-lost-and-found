import { randomUUID } from 'node:crypto';
import type {
  AbuseReport,
  AuditLogEntry,
  ClaimMessage,
  ClaimRequest,
  HandoverStatus,
  ItemStatus,
  MatchCandidate,
  NotificationRecord,
  PrivateItemDetails,
  PublicItemReport,
} from '@/types';
import { buildDirectionsUrl, DEFAULT_MMMUT_CAMPUS_LOCATIONS } from '@/lib/workflows/campus';
import type {
  StoredHandoverRecord,
  WorkflowBackendDependencies,
  WorkflowSessionUser,
} from '@/lib/workflows/deps';
import { hashHandoverCode } from '@/lib/workflows/handover';
import { filterAndPaginatePublicItems } from '@/lib/workflows/search';

export interface InMemoryTestHarness {
  deps: WorkflowBackendDependencies;
  publicItems: Map<string, PublicItemReport>;
  privateItems: Map<string, PrivateItemDetails>;
  claims: Map<string, ClaimRequest>;
  messages: Map<string, ClaimMessage[]>;
  matches: Map<string, MatchCandidate>;
  handovers: Map<string, StoredHandoverRecord>;
  abuseReports: AbuseReport[];
  auditLogs: Omit<AuditLogEntry, 'id' | 'createdAt'>[];
  notifications: Omit<NotificationRecord, 'id' | 'createdAt' | 'read' | 'readAt'>[];
  users: Map<string, WorkflowSessionUser>;
  setItemStatus: (itemId: string, status: ItemStatus, approvedAt?: string | null) => void;
  seedHandover: (params: {
    claimId: string;
    itemId: string;
    claimantUid: string;
    custodianUid: string;
    code: string;
    status?: HandoverStatus;
  }) => StoredHandoverRecord;
  resetRateLimits: () => void;
}

export function createInMemoryHarness(nowIso = '2026-12-26T08:00:00.000Z'): InMemoryTestHarness {
  const publicItems = new Map<string, PublicItemReport>();
  const privateItems = new Map<string, PrivateItemDetails>();
  const claims = new Map<string, ClaimRequest>();
  const messages = new Map<string, ClaimMessage[]>();
  const matches = new Map<string, MatchCandidate>();
  const handovers = new Map<string, StoredHandoverRecord>();
  const abuseReports: AbuseReport[] = [];
  const auditLogs: Omit<AuditLogEntry, 'id' | 'createdAt'>[] = [];
  const notifications: Omit<NotificationRecord, 'id' | 'createdAt' | 'read' | 'readAt'>[] = [];
  const users = new Map<string, WorkflowSessionUser>();
  const rateCounts = new Map<string, number>();

  let seq = 0;
  const nextId = (prefix: string) => {
    seq += 1;
    return `${prefix}_${seq}`;
  };

  const deps: WorkflowBackendDependencies = {
    async getSessionUser(request: Request): Promise<WorkflowSessionUser | null> {
      const auth = request.headers.get('authorization');
      if (!auth || !auth.startsWith('Bearer ')) return null;
      const uid = auth.slice('Bearer '.length).trim();
      return users.get(uid) ?? null;
    },
    campusLocations: {
      async listActive() {
        return [...DEFAULT_MMMUT_CAMPUS_LOCATIONS];
      },
    },
    items: {
      async listPublic(filters) {
        return filterAndPaginatePublicItems([...publicItems.values()], filters, {
          allowAllStatuses: Boolean(filters.status),
        });
      },
      async listAllForInternalMatching(kind) {
        const all = [...publicItems.values()];
        return kind ? all.filter((i) => i.kind === kind) : all;
      },
      async getPublicById(itemId) {
        return publicItems.get(itemId) ?? null;
      },
      async getPrivateById(itemId) {
        return privateItems.get(itemId) ?? null;
      },
      async createSplit(payload) {
        const id = nextId('item');
        const publicItem: PublicItemReport = {
          id,
          kind: payload.input.kind,
          name: payload.input.name,
          category: payload.input.category,
          publicDescription: payload.sanitizedDescription,
          photoUrls: payload.input.photos ?? [],
          campusLocationId: payload.input.campusLocationId,
          locationLabel: payload.locationLabel,
          approxGeo: payload.approxGeo,
          eventDate: payload.input.eventDate,
          approxTimeSlot: payload.approxTimeSlot,
          attributes: payload.input.attributes ?? {},
          status: payload.status,
          isHighValue: Boolean(payload.input.isHighValue),
          approvedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const privateDetails: PrivateItemDetails = {
          itemId: id,
          reporterUid: payload.reporterUid,
          reporterRole: payload.reporterRole,
          exactGeo: payload.input.exactGeo ?? null,
          identifyingDetails: payload.input.identifyingDetails,
          verificationPrompts: payload.input.verificationPrompts ?? [],
          custodyType: payload.input.custodyType ?? null,
          custodyLocationNote: payload.input.custodyLocationNote ?? null,
          contactPreference: payload.input.contactPreference ?? 'in_app',
          eventTimeExact: payload.input.eventTimeExact ?? null,
          duplicateOfItemId: payload.duplicateOfItemId,
          moderationNote: null,
          reviewedByUid: null,
          abuseReportCount: 0,
        };
        publicItems.set(id, publicItem);
        privateItems.set(id, privateDetails);
        return { publicItem, privateDetails };
      },
      async updateSplit(itemId, patch, derived) {
        const existingPub = publicItems.get(itemId)!;
        const existingPriv = privateItems.get(itemId)!;
        const publicItem: PublicItemReport = {
          ...existingPub,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.category !== undefined ? { category: patch.category } : {}),
          ...(derived.sanitizedDescription !== undefined
            ? { publicDescription: derived.sanitizedDescription }
            : {}),
          ...(patch.photos !== undefined ? { photoUrls: patch.photos } : {}),
          ...(patch.campusLocationId !== undefined ? { campusLocationId: patch.campusLocationId } : {}),
          ...(derived.locationLabel !== undefined ? { locationLabel: derived.locationLabel } : {}),
          ...(derived.approxGeo !== undefined ? { approxGeo: derived.approxGeo } : {}),
          ...(patch.eventDate !== undefined ? { eventDate: patch.eventDate } : {}),
          ...(patch.attributes !== undefined ? { attributes: patch.attributes } : {}),
          ...(derived.nextStatus !== undefined ? { status: derived.nextStatus } : {}),
          updatedAt: nowIso,
        };
        const privateDetails: PrivateItemDetails = {
          ...existingPriv,
          ...(patch.identifyingDetails !== undefined
            ? { identifyingDetails: patch.identifyingDetails }
            : {}),
          ...(patch.verificationPrompts !== undefined
            ? { verificationPrompts: patch.verificationPrompts }
            : {}),
          ...(patch.custodyType !== undefined ? { custodyType: patch.custodyType } : {}),
          ...(patch.custodyLocationNote !== undefined
            ? { custodyLocationNote: patch.custodyLocationNote }
            : {}),
        };
        publicItems.set(itemId, publicItem);
        privateItems.set(itemId, privateDetails);
        return { publicItem, privateDetails };
      },
      async setStatus(itemId, nextStatus) {
        const existing = publicItems.get(itemId)!;
        const updated: PublicItemReport = {
          ...existing,
          status: nextStatus,
          updatedAt: nowIso,
          ...(nextStatus === 'approved' && !existing.approvedAt ? { approvedAt: nowIso } : {}),
        };
        publicItems.set(itemId, updated);
        return updated;
      },
      async incrementAbuseCount(itemId) {
        const priv = privateItems.get(itemId)!;
        const updated: PrivateItemDetails = {
          ...priv,
          abuseReportCount: priv.abuseReportCount + 1,
        };
        privateItems.set(itemId, updated);
        return updated.abuseReportCount;
      },
    },
    matches: {
      async listForItem(itemId, kind) {
        return [...matches.values()].filter((m) =>
          kind === 'lost' ? m.lostItemId === itemId : m.foundItemId === itemId,
        );
      },
      async getById(matchId) {
        return matches.get(matchId) ?? null;
      },
      async upsertMany(candidates) {
        for (const c of candidates) {
          const prev = matches.get(c.id);
          if (!prev) matches.set(c.id, c);
        }
      },
      async dismiss(matchId) {
        const prev = matches.get(matchId)!;
        const next: MatchCandidate = { ...prev, status: 'dismissed' };
        matches.set(matchId, next);
        return next;
      },
    },
    claims: {
      async create(payload) {
        const id = nextId('claim');
        const record: ClaimRequest = {
          id,
          itemId: payload.input.itemId,
          relatedLostItemId: payload.input.relatedLostItemId ?? null,
          claimantUid: payload.claimantUid,
          finderUid: payload.finderUid,
          answers: payload.input.answers,
          evidencePaths: payload.input.evidencePaths ?? [],
          status: payload.status,
          suspicionScore: payload.suspicionScore,
          suspicionSignals: payload.suspicionSignals,
          reviewedByUid: null,
          reviewNote: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        claims.set(id, record);
        return record;
      },
      async getById(claimId) {
        return claims.get(claimId) ?? null;
      },
      async listByClaimant(claimantUid) {
        const list = [...claims.values()].filter((c) => c.claimantUid === claimantUid);
        return { items: list, nextCursor: null, total: list.length };
      },
      async listByFinder(finderUid) {
        const list = [...claims.values()].filter((c) => c.finderUid === finderUid);
        return { items: list, nextCursor: null, total: list.length };
      },
      async listByItem(itemId) {
        return [...claims.values()].filter((c) => c.itemId === itemId);
      },
      async updateStatus(claimId, status, reviewNote) {
        const prev = claims.get(claimId)!;
        const updated: ClaimRequest = {
          ...prev,
          status,
          ...(reviewNote !== undefined ? { reviewNote } : {}),
          updatedAt: nowIso,
        };
        claims.set(claimId, updated);
        return updated;
      },
      async listMessages(claimId) {
        const list = messages.get(claimId) ?? [];
        return { items: list, nextCursor: null, total: list.length };
      },
      async addMessage(payload) {
        const msg: ClaimMessage = {
          id: `msg_${randomUUID().slice(0, 8)}`,
          claimId: payload.claimId,
          senderUid: payload.senderUid,
          senderRoleLabel: payload.senderRoleLabel,
          body: payload.body,
          redacted: payload.redacted,
          createdAt: nowIso,
        };
        const list = messages.get(payload.claimId) ?? [];
        list.push(msg);
        messages.set(payload.claimId, list);
        return msg;
      },
    },
    handovers: {
      async getByClaimId(claimId) {
        for (const h of handovers.values()) {
          if (h.claimId === claimId) return h;
        }
        return null;
      },
      async confirmSide(handoverId, side, confirmedAtIso, adminWitnessUid) {
        const prev = handovers.get(handoverId)!;
        const next: StoredHandoverRecord = {
          ...prev,
          claimantConfirmedAt: side === 'claimant' ? confirmedAtIso : prev.claimantConfirmedAt,
          custodianConfirmedAt: side === 'custodian' ? confirmedAtIso : prev.custodianConfirmedAt,
          ...(adminWitnessUid ? { adminWitnessUid } : {}),
        };
        next.status =
          next.claimantConfirmedAt && next.custodianConfirmedAt
            ? 'completed'
            : 'awaiting_confirmation';
        handovers.set(handoverId, next);
        return next;
      },
    },
    abuseReports: {
      async create(input, reporterUid) {
        const report: AbuseReport = {
          id: nextId('abuse'),
          targetType: input.targetType,
          targetId: input.targetId,
          reporterUid,
          reason: input.reason,
          details: input.details,
          status: 'open',
          handledByUid: null,
          resolutionNote: null,
          createdAt: nowIso,
          resolvedAt: null,
        };
        abuseReports.push(report);
        return report;
      },
      async countOpenAgainstUser(targetUid) {
        return abuseReports.filter(
          (r) => r.targetType === 'user' && r.targetId === targetUid && r.status === 'open',
        ).length;
      },
    },
    rateLimiter: {
      async check(bucket, limit) {
        const next = (rateCounts.get(bucket) ?? 0) + 1;
        rateCounts.set(bucket, next);
        return { allowed: next <= limit };
      },
    },
    audit: {
      async append(entry) {
        auditLogs.push(entry);
      },
    },
    notifications: {
      async send(payload) {
        notifications.push(payload);
      },
    },
  };

  return {
    deps,
    publicItems,
    privateItems,
    claims,
    messages,
    matches,
    handovers,
    abuseReports,
    auditLogs,
    notifications,
    users,
    setItemStatus(itemId, status, approvedAt = nowIso) {
      const existing = publicItems.get(itemId)!;
      publicItems.set(itemId, { ...existing, status, approvedAt });
    },
    seedHandover({ claimId, itemId, claimantUid, custodianUid, code, status = 'scheduled' }) {
      const id = nextId('handover');
      const meetingGeo = { lat: 26.7322, lng: 83.4316 };
      const record: StoredHandoverRecord = {
        id,
        claimId,
        itemId,
        claimantUid,
        custodianUid,
        meetingSpotLabel: 'Main Gate & Central Security Office',
        meetingGeo,
        directionsUrl: buildDirectionsUrl(meetingGeo),
        scheduledWindowStart: '2026-12-27T10:00:00.000Z',
        scheduledWindowEnd: '2026-12-27T12:00:00.000Z',
        claimantConfirmedAt: null,
        custodianConfirmedAt: null,
        adminWitnessUid: null,
        status,
        verificationCodeHash: hashHandoverCode(code),
      };
      handovers.set(id, record);
      return record;
    },
    resetRateLimits() {
      rateCounts.clear();
    },
  };
}
