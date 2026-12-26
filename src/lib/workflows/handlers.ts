import { randomUUID } from 'node:crypto';
import {
  PUBLIC_VISIBLE_STATUSES,
  type ApiResponse,
  type ClaimRequest,
  type ClaimSummaryForParticipant,
  type ErrorCode,
  type HandoverRecord,
} from '@/types';
import { computeApproxGeo, findCampusLocation } from './campus';
import {
  ABUSE_REPORTS_PER_HOUR_LIMIT,
  CLAIMS_PER_HOUR_LIMIT,
  DEFAULT_PAGE_LIMIT,
  ITEMS_PER_HOUR_LIMIT,
  MAX_PAGE_LIMIT,
  MESSAGES_PER_MINUTE_LIMIT,
} from './constants';
import {
  DependencyUnavailableError,
  hasAdminPermission,
  type StoredHandoverRecord,
  type WorkflowBackendDependencies,
  type WorkflowSessionUser,
} from './deps';
import { detectDuplicateCandidates } from './duplicates';
import { verifyHandoverCode } from './handover';
import { findMatchCandidates } from './matching';
import { evaluateClaimSuspicion } from './moderation';
import {
  buildItemDetailResponse,
  buildSearchKeywords,
  redactContactInfo,
  sanitizePublicDescription,
  toApproxTimeSlot,
  toClaimSummaryForParticipant,
} from './privacy';
import {
  canClaimItemStatus,
  canTransitionClaimStatus,
  canTransitionHandoverStatus,
  canTransitionItemStatus,
  canWithdrawClaimStatus,
  CLAIM_PRE_APPROVAL_STATUSES,
  HANDOVER_VISIBLE_CLAIM_STATUSES,
  isMaterialItemEdit,
  UNCLAIMED_ITEM_DELETABLE_STATUSES,
} from './status';
import {
  validateClaimMessageBody,
  validateCreateAbuseReportInput,
  validateCreateClaimInput,
  validateCreateItemInput,
  validateDuplicateCheckInput,
  validateHandoverConfirmation,
  validateItemFilterParams,
  validateUpdateItemInput,
} from './validation';

function makeRequestId(): string {
  return `req_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

const PUBLIC_VISIBLE_SET = new Set<string>(PUBLIC_VISIBLE_STATUSES);

function jsonSuccess<T>(
  data: T,
  status = 200,
  meta?: { nextCursor?: string | null; total?: number },
): Response {
  const payload: ApiResponse<T> = {
    ok: true,
    data,
    requestId: makeRequestId(),
    ...(meta ? { meta } : {}),
  };
  return Response.json(payload, { status });
}

function jsonError(
  code: ErrorCode,
  message: string,
  status: number,
  details?: Record<string, string[]>,
): Response {
  const payload: ApiResponse<never> = {
    ok: false,
    error: { code, message, ...(details ? { details } : {}) },
    requestId: makeRequestId(),
  };
  return Response.json(payload, { status });
}

/** Basic CSRF origin check for cookie-authenticated mutations (skipped for Bearer API tokens). */
function checkSameOrigin(request: Request): boolean {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return true;
  }
  const origin = request.headers.get('origin');
  if (!origin) {
    // Allow non-browser server-to-server calls without Origin header.
    return true;
  }
  try {
    const reqUrl = new URL(request.url);
    const originUrl = new URL(origin);
    return reqUrl.host === originUrl.host;
  } catch {
    return false;
  }
}

async function parseJsonBody(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  try {
    const value: unknown = await request.json();
    return { ok: true, value };
  } catch {
    return { ok: false, response: jsonError('BAD_REQUEST', 'Invalid JSON request body.', 400) };
  }
}

async function requireVerifiedUser(
  request: Request,
  deps: WorkflowBackendDependencies,
): Promise<{ ok: true; user: WorkflowSessionUser } | { ok: false; response: Response }> {
  const user = await deps.getSessionUser(request);
  if (!user) {
    return { ok: false, response: jsonError('UNAUTHENTICATED', 'Authentication required.', 401) };
  }
  if (user.accountStatus === 'disabled' || user.accountStatus === 'deleted') {
    return { ok: false, response: jsonError('ACCOUNT_DISABLED', 'This account is disabled.', 403) };
  }
  if (user.role === 'visitor' && !user.emailVerified) {
    return {
      ok: false,
      response: jsonError('EMAIL_NOT_VERIFIED', 'Verify your email address before continuing.', 403),
    };
  }
  if (user.role === 'student' && !user.phoneVerified) {
    return {
      ok: false,
      response: jsonError('OTP_REQUIRED', 'Complete mobile OTP verification before continuing.', 403),
    };
  }
  return { ok: true, user };
}

function stripHandoverSecret(record: StoredHandoverRecord): HandoverRecord {
  const { verificationCodeHash: _secret, ...safe } = record;
  void _secret;
  return safe;
}

function wrapError(err: unknown): Response {
  if (err instanceof DependencyUnavailableError) {
    return jsonError('INTERNAL_ERROR', err.message, 503);
  }
  return jsonError('INTERNAL_ERROR', 'Unexpected server error.', 500);
}

/** GET /api/items — Public browse/search/filter strictly over `itemsPublic`. */
export async function handleListItems(request: Request, deps: WorkflowBackendDependencies): Promise<Response> {
  try {
    const url = new URL(request.url);
    const parsed = validateItemFilterParams(url.searchParams);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Invalid query parameters.', 422, parsed.details);
    }

    // Never allow public listing endpoint to leak non-public moderation statuses.
    const safeFilters = { ...parsed.value };
    if (safeFilters.status && !PUBLIC_VISIBLE_SET.has(safeFilters.status)) {
      const user = await deps.getSessionUser(request);
      if (!user || !hasAdminPermission(user, 'items:moderate')) {
        return jsonError('FORBIDDEN', 'Only moderators can filter non-public item statuses.', 403);
      }
    }

    const result = await deps.items.listPublic(safeFilters);
    return jsonSuccess(result.items, 200, {
      nextCursor: result.nextCursor,
      ...(result.total !== undefined ? { total: result.total } : {}),
    });
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/items — Create split public/private lost or found report (`pending_review`). */
export async function handleCreateItem(request: Request, deps: WorkflowBackendDependencies): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const rate = await deps.rateLimiter.check(`items:create:${auth.user.uid}`, ITEMS_PER_HOUR_LIMIT, 3600);
    if (!rate.allowed) {
      return jsonError('RATE_LIMITED', 'Too many reports submitted. Please try again later.', 429);
    }

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateCreateItemInput(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Report validation failed.', 422, parsed.details);
    }

    const locations = await deps.campusLocations.listActive();
    const zone = findCampusLocation(locations, parsed.value.campusLocationId);
    if (!zone) {
      return jsonError('VALIDATION_ERROR', 'Unknown or inactive campus location.', 422, {
        campusLocationId: ['Select a valid MMMUT campus zone.'],
      });
    }

    const sanitized = sanitizePublicDescription(parsed.value.publicDescription);
    const existingSameKind = await deps.items.listAllForInternalMatching(parsed.value.kind);
    const duplicates = detectDuplicateCandidates(
      {
        kind: parsed.value.kind,
        name: parsed.value.name,
        category: parsed.value.category,
        campusLocationId: parsed.value.campusLocationId,
        eventDate: parsed.value.eventDate,
        publicDescription: sanitized.text,
      },
      existingSameKind,
    );

    const seed = `${auth.user.uid}:${parsed.value.campusLocationId}:${parsed.value.eventDate}:${parsed.value.name}`;
    const approxGeo = computeApproxGeo(zone, seed, Boolean(parsed.value.isHighValue));
    const keywords = buildSearchKeywords([
      parsed.value.name,
      parsed.value.category,
      sanitized.text,
      zone.name,
      parsed.value.attributes?.color,
      parsed.value.attributes?.brand,
      parsed.value.attributes?.material,
    ]);

    const { publicItem } = await deps.items.createSplit({
      input: parsed.value,
      sanitizedDescription: sanitized.text,
      locationLabel: zone.name,
      approxGeo,
      approxTimeSlot: toApproxTimeSlot(parsed.value.eventTimeExact),
      keywords,
      reporterUid: auth.user.uid,
      reporterRole: auth.user.role,
      duplicateOfItemId: duplicates[0]?.itemId ?? null,
      status: 'pending_review',
    });

    return jsonSuccess(
      {
        item: publicItem,
        piiRedacted: sanitized.redacted,
        possibleDuplicates: duplicates,
      },
      201,
    );
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/items/duplicate-check — Check likely duplicates before submit. */
export async function handleDuplicateCheck(
  request: Request,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin request rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateDuplicateCheckInput(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Invalid duplicate check payload.', 422, parsed.details);
    }

    const existing = await deps.items.listAllForInternalMatching(parsed.value.kind);
    const candidates = detectDuplicateCandidates(parsed.value, existing);
    return jsonSuccess({ candidates });
  } catch (err) {
    return wrapError(err);
  }
}

/** GET /api/items/[id] — Public item detail; `privateDetails` ONLY for reporter or Admin. */
export async function handleGetItem(
  request: Request,
  itemId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    const publicItem = await deps.items.getPublicById(itemId);
    if (!publicItem) {
      return jsonError('NOT_FOUND', 'Item report not found.', 404);
    }
    const privateDetails = await deps.items.getPrivateById(itemId);
    const viewer = await deps.getSessionUser(request);
    const viewerIsAdmin = Boolean(viewer && hasAdminPermission(viewer, 'items:moderate'));
    const isOwner = Boolean(viewer && privateDetails && privateDetails.reporterUid === viewer.uid);

    const isPubliclyVisible = PUBLIC_VISIBLE_SET.has(publicItem.status);

    if (!isPubliclyVisible && !isOwner && !viewerIsAdmin) {
      return jsonError('NOT_FOUND', 'Item report not found.', 404);
    }

    return jsonSuccess(
      buildItemDetailResponse(publicItem, privateDetails, viewer?.uid ?? null, viewerIsAdmin),
    );
  } catch (err) {
    return wrapError(err);
  }
}

/** PATCH /api/items/[id] — Reporter or Admin edit; material edits on approved items revert to `pending_review`. */
export async function handleUpdateItem(
  request: Request,
  itemId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const existing = await deps.items.getPublicById(itemId);
    const privateDetails = await deps.items.getPrivateById(itemId);
    if (!existing || !privateDetails) {
      return jsonError('NOT_FOUND', 'Item report not found.', 404);
    }

    const isOwner = privateDetails.reporterUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'items:moderate');
    if (!isOwner && !isAdmin) {
      return jsonError('FORBIDDEN', 'You do not have permission to edit this report.', 403);
    }
    if (existing.status === 'returned' || existing.status === 'archived') {
      return jsonError('CONFLICT', 'Returned or archived reports cannot be edited.', 409);
    }

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateUpdateItemInput(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Update validation failed.', 422, parsed.details);
    }

    const derived: {
      sanitizedDescription?: string;
      locationLabel?: string;
      approxGeo?: ReturnType<typeof computeApproxGeo>;
      keywords?: string[];
      nextStatus?: typeof existing.status;
    } = {};

    if (parsed.value.publicDescription !== undefined) {
      derived.sanitizedDescription = sanitizePublicDescription(parsed.value.publicDescription).text;
    }
    if (parsed.value.campusLocationId !== undefined) {
      const locations = await deps.campusLocations.listActive();
      const zone = findCampusLocation(locations, parsed.value.campusLocationId);
      if (!zone) {
        return jsonError('VALIDATION_ERROR', 'Unknown or inactive campus location.', 422, {
          campusLocationId: ['Select a valid MMMUT campus zone.'],
        });
      }
      derived.locationLabel = zone.name;
      derived.approxGeo = computeApproxGeo(zone, existing.id, existing.isHighValue);
    }

    if (
      parsed.value.name !== undefined ||
      parsed.value.category !== undefined ||
      derived.sanitizedDescription !== undefined ||
      derived.locationLabel !== undefined ||
      parsed.value.attributes !== undefined
    ) {
      const attrs = parsed.value.attributes ?? existing.attributes;
      derived.keywords = buildSearchKeywords([
        parsed.value.name ?? existing.name,
        parsed.value.category ?? existing.category,
        derived.sanitizedDescription ?? existing.publicDescription,
        derived.locationLabel ?? existing.locationLabel,
        attrs.color,
        attrs.brand,
        attrs.material,
      ]);
    }

    if (
      !isAdmin &&
      (existing.status === 'approved' || existing.status === 'matched') &&
      isMaterialItemEdit(parsed.value)
    ) {
      if (canTransitionItemStatus(existing.status, 'pending_review')) {
        derived.nextStatus = 'pending_review';
      }
    }

    const updated = await deps.items.updateSplit(itemId, parsed.value, derived);
    return jsonSuccess(
      buildItemDetailResponse(updated.publicItem, updated.privateDetails, auth.user.uid, isAdmin),
    );
  } catch (err) {
    return wrapError(err);
  }
}

/** DELETE /api/items/[id] — Archive/withdraw report (Reporter only while unclaimed, or Admin). */
export async function handleDeleteItem(
  request: Request,
  itemId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const existing = await deps.items.getPublicById(itemId);
    const privateDetails = await deps.items.getPrivateById(itemId);
    if (!existing || !privateDetails) {
      return jsonError('NOT_FOUND', 'Item report not found.', 404);
    }

    const isOwner = privateDetails.reporterUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'items:moderate');
    if (!isOwner && !isAdmin) {
      return jsonError('FORBIDDEN', 'You do not have permission to archive this report.', 403);
    }
    if (!isAdmin && !UNCLAIMED_ITEM_DELETABLE_STATUSES.has(existing.status)) {
      return jsonError('CONFLICT', 'Claimed or handed-over items cannot be removed by the reporter.', 409);
    }
    if (!canTransitionItemStatus(existing.status, 'archived')) {
      return jsonError('CONFLICT', `Cannot archive item in status "${existing.status}".`, 409);
    }

    const archived = await deps.items.setStatus(itemId, 'archived');
    await deps.audit?.append({
      actorUid: auth.user.uid,
      actorRole: auth.user.role,
      action: 'item.archived',
      severity: 'info',
      targetType: 'item',
      targetId: itemId,
      ipHash: null,
      userAgentSummary: null,
      diffSummary: { previousStatus: existing.status, nextStatus: 'archived' },
      requestId: makeRequestId(),
    });

    return jsonSuccess({ item: archived });
  } catch (err) {
    return wrapError(err);
  }
}

/** GET /api/matches/[itemId] — Explainable rule-based candidates (Reporter or Admin only). */
export async function handleGetMatches(
  request: Request,
  itemId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const item = await deps.items.getPublicById(itemId);
    const privateDetails = await deps.items.getPrivateById(itemId);
    if (!item || !privateDetails) {
      return jsonError('NOT_FOUND', 'Item report not found.', 404);
    }

    const isOwner = privateDetails.reporterUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'items:moderate');
    if (!isOwner && !isAdmin) {
      return jsonError('FORBIDDEN', 'Only the reporter or a moderator can view item matches.', 403);
    }

    const stored = await deps.matches.listForItem(itemId, item.kind);
    const dismissedIds = new Set(stored.filter((m) => m.status === 'dismissed').map((m) => m.id));
    const oppositeKind = item.kind === 'lost' ? 'found' : 'lost';
    const oppositeItems = await deps.items.listAllForInternalMatching(oppositeKind);
    const computed = findMatchCandidates(item, oppositeItems);

    const activeMatches = computed.filter((m) => !dismissedIds.has(m.id));
    if (activeMatches.length > 0) {
      await deps.matches.upsertMany(activeMatches);
    }

    return jsonSuccess({ matches: activeMatches });
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/matches/[matchId]/dismiss — Reporter dismisses a suggested match. */
export async function handleDismissMatch(
  request: Request,
  matchId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const match = await deps.matches.getById(matchId);
    if (!match) {
      return jsonError('NOT_FOUND', 'Match candidate not found.', 404);
    }

    const lostPrivate = await deps.items.getPrivateById(match.lostItemId);
    const foundPrivate = await deps.items.getPrivateById(match.foundItemId);
    const isReporter =
      lostPrivate?.reporterUid === auth.user.uid || foundPrivate?.reporterUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'items:moderate');
    if (!isReporter && !isAdmin) {
      return jsonError('FORBIDDEN', 'Only a reporter of either matched item can dismiss it.', 403);
    }

    const updated = await deps.matches.dismiss(matchId);
    return jsonSuccess({ match: updated });
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/claims — Submit ownership claim with suspicion scoring. */
export async function handleCreateClaim(request: Request, deps: WorkflowBackendDependencies): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const rate = await deps.rateLimiter.check(`claims:create:${auth.user.uid}`, CLAIMS_PER_HOUR_LIMIT, 3600);
    if (!rate.allowed) {
      return jsonError('RATE_LIMITED', 'Too many claim submissions. Please try again later.', 429);
    }

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateCreateClaimInput(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Claim validation failed.', 422, parsed.details);
    }

    const item = await deps.items.getPublicById(parsed.value.itemId);
    const privateDetails = await deps.items.getPrivateById(parsed.value.itemId);
    if (!item || !privateDetails) {
      return jsonError('NOT_FOUND', 'Target item report not found.', 404);
    }
    if (!canClaimItemStatus(item.status)) {
      return jsonError('CONFLICT', `Item is not currently open for claims (status: ${item.status}).`, 409);
    }
    if (privateDetails.reporterUid === auth.user.uid) {
      return jsonError('BAD_REQUEST', 'You cannot submit an ownership claim on your own report.', 400);
    }

    const existingItemClaims = await deps.claims.listByItem(item.id);
    const hasOpenDuplicate = existingItemClaims.some(
      (c) =>
        c.claimantUid === auth.user.uid &&
        !['rejected', 'withdrawn', 'completed'].includes(c.status),
    );
    if (hasOpenDuplicate) {
      return jsonError('DUPLICATE_DETECTED', 'You already have an active claim for this item.', 409);
    }

    const priorResult = await deps.claims.listByClaimant(auth.user.uid, undefined, 50);
    const thirtyDaysAgoMs = Date.now() - 30 * 86_400_000;
    const rejectedClaimsLast30Days = priorResult.items.filter(
      (c) => c.status === 'rejected' && Date.parse(c.updatedAt) >= thirtyDaysAgoMs,
    ).length;
    const openAbuseReportsAgainstClaimant = await deps.abuseReports.countOpenAgainstUser(auth.user.uid);

    const suspicion = evaluateClaimSuspicion({
      accountCreatedAtIso: auth.user.createdAt,
      item,
      answers: parsed.value.answers,
      rejectedClaimsLast30Days,
      priorClaimsByClaimant: priorResult.items,
      openAbuseReportsAgainstClaimant,
      strikeCount: auth.user.strikeCount,
    });

    const initialStatus = suspicion.shouldFlag ? 'flagged' : 'submitted';
    const claim = await deps.claims.create({
      input: parsed.value,
      claimantUid: auth.user.uid,
      finderUid: privateDetails.reporterUid,
      status: initialStatus,
      suspicionScore: suspicion.score,
      suspicionSignals: suspicion.signals,
    });

    if (canTransitionItemStatus(item.status, 'claim_pending')) {
      await deps.items.setStatus(item.id, 'claim_pending');
    }

    if (suspicion.shouldFlag) {
      await deps.audit?.append({
        actorUid: auth.user.uid,
        actorRole: auth.user.role,
        action: 'claim.flagged_suspicious',
        severity: 'warning',
        targetType: 'claim',
        targetId: claim.id,
        ipHash: null,
        userAgentSummary: null,
        diffSummary: {
          itemId: item.id,
          suspicionScore: suspicion.score,
          signalCodes: suspicion.signals.map((s) => s.code),
        },
        requestId: makeRequestId(),
      });
    }

    await deps.notifications?.send({
      recipientUid: privateDetails.reporterUid,
      type: 'claim_received',
      title: 'New ownership claim submitted',
      body: `A claim was submitted for "${item.name}" and is pending review.`,
      actionUrl: `/claims/${claim.id}`,
      channels: ['in_app'],
      entityRef: { type: 'claim', id: claim.id },
    });

    return jsonSuccess({ claim }, 201);
  } catch (err) {
    return wrapError(err);
  }
}

/** GET /api/claims — Own submitted claims + redacted claims on own found items. */
export async function handleListClaims(request: Request, deps: WorkflowBackendDependencies): Promise<Response> {
  try {
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const url = new URL(request.url);
    const cursor = url.searchParams.get('cursor') ?? undefined;
    const rawLimit = Number(url.searchParams.get('limit') ?? DEFAULT_PAGE_LIMIT);
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= MAX_PAGE_LIMIT
      ? rawLimit
      : DEFAULT_PAGE_LIMIT;

    const [submitted, received] = await Promise.all([
      deps.claims.listByClaimant(auth.user.uid, cursor, limit),
      deps.claims.listByFinder(auth.user.uid, undefined, limit),
    ]);

    const receivedSummaries: ClaimSummaryForParticipant[] = received.items
      .filter((c) => c.claimantUid !== auth.user.uid)
      .map(toClaimSummaryForParticipant);

    return jsonSuccess(
      {
        submittedClaims: submitted.items as ClaimRequest[],
        receivedClaims: receivedSummaries,
      },
      200,
      { nextCursor: submitted.nextCursor },
    );
  } catch (err) {
    return wrapError(err);
  }
}

/** GET /api/claims/[id] — Claimant/Admin full view; finder gets redacted summary; others 403. */
export async function handleGetClaim(
  request: Request,
  claimId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const claim = await deps.claims.getById(claimId);
    if (!claim) {
      return jsonError('NOT_FOUND', 'Claim not found.', 404);
    }

    const isClaimant = claim.claimantUid === auth.user.uid;
    const isFinder = claim.finderUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'claims:review');

    if (!isClaimant && !isFinder && !isAdmin) {
      return jsonError('FORBIDDEN', 'You do not have access to this claim.', 403);
    }

    if (isClaimant || isAdmin) {
      return jsonSuccess({ role: isAdmin ? 'admin' : 'claimant', claim });
    }
    return jsonSuccess({ role: 'finder', claimSummary: toClaimSummaryForParticipant(claim) });
  } catch (err) {
    return wrapError(err);
  }
}

/** GET /api/claims/[id]/messages — Paginated claim chat for participants & Admins. */
export async function handleListClaimMessages(
  request: Request,
  claimId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const claim = await deps.claims.getById(claimId);
    if (!claim) {
      return jsonError('NOT_FOUND', 'Claim not found.', 404);
    }

    const isClaimant = claim.claimantUid === auth.user.uid;
    const isFinder = claim.finderUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'claims:review');
    if (!isClaimant && !isFinder && !isAdmin) {
      return jsonError('FORBIDDEN', 'Only claim participants or reviewers can read messages.', 403);
    }

    const url = new URL(request.url);
    const cursor = url.searchParams.get('cursor') ?? undefined;
    const rawLimit = Number(url.searchParams.get('limit') ?? 30);
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= MAX_PAGE_LIMIT ? rawLimit : 30;
    const page = await deps.claims.listMessages(claimId, cursor, limit);
    return jsonSuccess(page.items, 200, { nextCursor: page.nextCursor });
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/claims/[id]/messages — Redacts phone/email pre-approval. */
export async function handlePostClaimMessage(
  request: Request,
  claimId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const rate = await deps.rateLimiter.check(`claims:msg:${auth.user.uid}`, MESSAGES_PER_MINUTE_LIMIT, 60);
    if (!rate.allowed) {
      return jsonError('RATE_LIMITED', 'Slow down before sending more messages.', 429);
    }

    const claim = await deps.claims.getById(claimId);
    if (!claim) {
      return jsonError('NOT_FOUND', 'Claim not found.', 404);
    }

    const isClaimant = claim.claimantUid === auth.user.uid;
    const isFinder = claim.finderUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'claims:review');
    if (!isClaimant && !isFinder && !isAdmin) {
      return jsonError('FORBIDDEN', 'Only claim participants or reviewers can send messages.', 403);
    }
    if (claim.status === 'withdrawn' || claim.status === 'rejected') {
      return jsonError('CONFLICT', 'Messages cannot be sent on closed claims.', 409);
    }

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateClaimMessageBody(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Invalid message.', 422, parsed.details);
    }

    const shouldRedact = CLAIM_PRE_APPROVAL_STATUSES.has(claim.status);
    const processed = shouldRedact
      ? redactContactInfo(parsed.value.body)
      : { text: parsed.value.body, redacted: false };

    const senderRoleLabel = isAdmin ? 'admin' : isClaimant ? 'claimant' : 'finder';
    const message = await deps.claims.addMessage({
      claimId,
      senderUid: auth.user.uid,
      senderRoleLabel,
      body: processed.text,
      redacted: processed.redacted,
    });

    return jsonSuccess({ message }, 201);
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/claims/[id]/withdraw — Claimant withdraws an open claim. */
export async function handleWithdrawClaim(
  request: Request,
  claimId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const claim = await deps.claims.getById(claimId);
    if (!claim) {
      return jsonError('NOT_FOUND', 'Claim not found.', 404);
    }
    if (claim.claimantUid !== auth.user.uid) {
      return jsonError('FORBIDDEN', 'Only the claimant can withdraw this claim.', 403);
    }
    if (!canWithdrawClaimStatus(claim.status) || !canTransitionClaimStatus(claim.status, 'withdrawn')) {
      return jsonError('CONFLICT', `Claim cannot be withdrawn from status "${claim.status}".`, 409);
    }

    const updated = await deps.claims.updateStatus(claimId, 'withdrawn');
    const remainingOpen = (await deps.claims.listByItem(claim.itemId)).some(
      (c) => c.id !== claim.id && !['withdrawn', 'rejected', 'completed'].includes(c.status),
    );
    if (!remainingOpen) {
      const item = await deps.items.getPublicById(claim.itemId);
      if (item && item.status === 'claim_pending' && canTransitionItemStatus(item.status, 'approved')) {
        await deps.items.setStatus(item.id, 'approved');
      }
    }

    return jsonSuccess({ claim: updated });
  } catch (err) {
    return wrapError(err);
  }
}

/** GET /api/claims/[id]/handover — Meeting spot & directions strictly after approval. */
export async function handleGetHandover(
  request: Request,
  claimId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const claim = await deps.claims.getById(claimId);
    if (!claim) {
      return jsonError('NOT_FOUND', 'Claim not found.', 404);
    }
    if (!HANDOVER_VISIBLE_CLAIM_STATUSES.has(claim.status)) {
      return jsonError('FORBIDDEN', 'Handover details are only released after Admin approval.', 403);
    }

    const handover = await deps.handovers.getByClaimId(claimId);
    if (!handover) {
      return jsonError('NOT_FOUND', 'Handover has not been scheduled yet.', 404);
    }

    const isClaimant = handover.claimantUid === auth.user.uid;
    const isCustodian = handover.custodianUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'claims:review');
    if (!isClaimant && !isCustodian && !isAdmin) {
      return jsonError('FORBIDDEN', 'Only handover participants or reviewers can access this.', 403);
    }

    return jsonSuccess({ handover: stripHandoverSecret(handover) });
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/claims/[id]/handover/confirm — Constant-time code verification; dual confirmation marks item `returned`. */
export async function handleConfirmHandover(
  request: Request,
  claimId: string,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const claim = await deps.claims.getById(claimId);
    if (!claim) {
      return jsonError('NOT_FOUND', 'Claim not found.', 404);
    }
    if (!HANDOVER_VISIBLE_CLAIM_STATUSES.has(claim.status)) {
      return jsonError('CONFLICT', 'Claim is not approved for handover confirmation.', 409);
    }

    const handover = await deps.handovers.getByClaimId(claimId);
    if (!handover) {
      return jsonError('NOT_FOUND', 'Handover record not found.', 404);
    }

    const isClaimant = handover.claimantUid === auth.user.uid;
    const isCustodian = handover.custodianUid === auth.user.uid;
    const isAdmin = hasAdminPermission(auth.user, 'claims:review');
    if (!isClaimant && !isCustodian && !isAdmin) {
      return jsonError('FORBIDDEN', 'Only handover participants or an Admin witness can confirm.', 403);
    }
    if (handover.status === 'completed') {
      return jsonError('CONFLICT', 'Handover is already completed.', 409);
    }
    if (handover.status === 'cancelled') {
      return jsonError('CONFLICT', 'Cancelled handover cannot be confirmed.', 409);
    }

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateHandoverConfirmation(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Invalid confirmation code.', 422, parsed.details);
    }

    if (!verifyHandoverCode(parsed.value.verificationCode, handover.verificationCodeHash)) {
      return jsonError('INVALID_CREDENTIALS', 'Incorrect handover verification code.', 401);
    }

    const side: 'claimant' | 'custodian' = isClaimant ? 'claimant' : 'custodian';
    if (
      (side === 'claimant' && handover.claimantConfirmedAt) ||
      (side === 'custodian' && handover.custodianConfirmedAt)
    ) {
      return jsonError('CONFLICT', 'Your confirmation has already been recorded.', 409);
    }

    const updated = await deps.handovers.confirmSide(
      handover.id,
      side,
      new Date().toISOString(),
      isAdmin && !isClaimant && !isCustodian ? auth.user.uid : null,
    );

    const bothConfirmed = Boolean(updated.claimantConfirmedAt && updated.custodianConfirmedAt);
    if (bothConfirmed && canTransitionHandoverStatus(handover.status, 'completed')) {
      if (canTransitionClaimStatus(claim.status, 'completed')) {
        await deps.claims.updateStatus(claim.id, 'completed');
      }
      const item = await deps.items.getPublicById(claim.itemId);
      if (item && canTransitionItemStatus(item.status, 'returned')) {
        await deps.items.setStatus(item.id, 'returned');
      }

      await deps.audit?.append({
        actorUid: auth.user.uid,
        actorRole: auth.user.role,
        action: 'handover.completed',
        severity: 'info',
        targetType: 'handover',
        targetId: handover.id,
        ipHash: null,
        userAgentSummary: null,
        diffSummary: { claimId: claim.id, itemId: claim.itemId, status: 'completed' },
        requestId: makeRequestId(),
      });
    }

    return jsonSuccess({
      handover: stripHandoverSecret(updated),
      itemReturned: bothConfirmed,
    });
  } catch (err) {
    return wrapError(err);
  }
}

/** POST /api/abuse-reports — Submit abuse report (rate-limited 5/hr/user). */
export async function handleCreateAbuseReport(
  request: Request,
  deps: WorkflowBackendDependencies,
): Promise<Response> {
  try {
    if (!checkSameOrigin(request)) {
      return jsonError('FORBIDDEN', 'Cross-origin mutation rejected.', 403);
    }
    const auth = await requireVerifiedUser(request, deps);
    if (!auth.ok) return auth.response;

    const rate = await deps.rateLimiter.check(`abuse:create:${auth.user.uid}`, ABUSE_REPORTS_PER_HOUR_LIMIT, 3600);
    if (!rate.allowed) {
      return jsonError('RATE_LIMITED', 'Abuse report limit reached (5/hour). Try again later.', 429);
    }

    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = validateCreateAbuseReportInput(bodyResult.value);
    if (!parsed.ok) {
      return jsonError('VALIDATION_ERROR', 'Invalid abuse report.', 422, parsed.details);
    }

    const report = await deps.abuseReports.create(parsed.value, auth.user.uid);
    if (parsed.value.targetType === 'item') {
      const targetItem = await deps.items.getPublicById(parsed.value.targetId);
      if (targetItem) {
        const count = await deps.items.incrementAbuseCount(targetItem.id);
        // Automatically flag heavily reported listings for moderator review.
        if (count >= 3 && canTransitionItemStatus(targetItem.status, 'flagged')) {
          await deps.items.setStatus(targetItem.id, 'flagged');
        }
      }
    }

    return jsonSuccess({ report }, 201);
  } catch (err) {
    return wrapError(err);
  }
}
