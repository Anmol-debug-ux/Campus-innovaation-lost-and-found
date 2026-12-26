import type {
  AbuseReport,
  ApiResponse,
  CampusLocation,
  ClaimMessage,
  ClaimRequest,
  ClaimSummaryForParticipant,
  CreateAbuseReportInput,
  CreateClaimInput,
  CreateItemInput,
  DuplicateCandidate,
  HandoverConfirmationInput,
  HandoverRecord,
  ItemDetailResponse,
  ItemFilterParams,
  MatchCandidate,
  PublicItemReport,
  UpdateItemInput,
} from '@/types';
import { DEFAULT_MMMUT_CAMPUS_LOCATIONS } from './campus';
import type { DuplicateCheckInput } from './validation';

export class WorkflowApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, string[]>;

  constructor(code: string, message: string, status: number, details?: Record<string, string[]>) {
    super(message);
    this.name = 'WorkflowApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function requestJson<T>(
  input: string,
  init?: RequestInit,
): Promise<{ data: T; meta?: { nextCursor?: string | null; total?: number } }> {
  const response = await fetch(input, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new WorkflowApiError(
      'INTERNAL_ERROR',
      `Server returned a non-JSON response (${response.status}).`,
      response.status,
    );
  }

  if (!response.ok || !payload.ok) {
    const err = payload && !payload.ok ? payload.error : undefined;
    throw new WorkflowApiError(
      err?.code ?? 'INTERNAL_ERROR',
      err?.message ?? `Request failed (${response.status}).`,
      response.status,
      err?.details,
    );
  }

  return { data: payload.data, meta: payload.meta };
}

export async function fetchCampusLocations(): Promise<CampusLocation[]> {
  try {
    const res = await requestJson<CampusLocation[]>('/api/campus/locations');
    return Array.isArray(res.data) && res.data.length > 0
      ? res.data
      : [...DEFAULT_MMMUT_CAMPUS_LOCATIONS];
  } catch {
    // Graceful fallback when Developer 1's /api/campus/locations is not yet deployed.
    return [...DEFAULT_MMMUT_CAMPUS_LOCATIONS];
  }
}

export async function listPublicItems(filters: ItemFilterParams): Promise<{
  items: PublicItemReport[];
  nextCursor: string | null;
  total?: number;
}> {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.kind) params.set('kind', filters.kind);
  if (filters.category) params.set('category', filters.category);
  if (filters.locationId) params.set('locationId', filters.locationId);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.cursor) params.set('cursor', filters.cursor);
  if (filters.limit) params.set('limit', String(filters.limit));

  const query = params.toString();
  const res = await requestJson<PublicItemReport[]>(`/api/items${query ? `?${query}` : ''}`);
  return {
    items: res.data,
    nextCursor: res.meta?.nextCursor ?? null,
    total: res.meta?.total,
  };
}

export async function checkDuplicates(input: DuplicateCheckInput): Promise<DuplicateCandidate[]> {
  const res = await requestJson<{ candidates: DuplicateCandidate[] }>('/api/items/duplicate-check', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data.candidates;
}

export async function createItemReport(input: CreateItemInput): Promise<{
  item: PublicItemReport;
  piiRedacted: boolean;
  possibleDuplicates: DuplicateCandidate[];
}> {
  const res = await requestJson<{
    item: PublicItemReport;
    piiRedacted: boolean;
    possibleDuplicates: DuplicateCandidate[];
  }>('/api/items', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function getItemDetail(itemId: string): Promise<ItemDetailResponse> {
  const res = await requestJson<ItemDetailResponse>(`/api/items/${encodeURIComponent(itemId)}`);
  return res.data;
}

export async function updateItemReport(itemId: string, patch: UpdateItemInput): Promise<ItemDetailResponse> {
  const res = await requestJson<ItemDetailResponse>(`/api/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.data;
}

export async function archiveItemReport(itemId: string): Promise<PublicItemReport> {
  const res = await requestJson<{ item: PublicItemReport }>(
    `/api/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
  );
  return res.data.item;
}

export async function fetchItemMatches(itemId: string): Promise<MatchCandidate[]> {
  const res = await requestJson<{ matches: MatchCandidate[] }>(
    `/api/matches/${encodeURIComponent(itemId)}`,
  );
  return res.data.matches;
}

export async function dismissItemMatch(matchId: string): Promise<MatchCandidate> {
  const res = await requestJson<{ match: MatchCandidate }>(
    `/api/matches/${encodeURIComponent(matchId)}/dismiss`,
    { method: 'POST' },
  );
  return res.data.match;
}

export async function submitClaim(input: CreateClaimInput): Promise<ClaimRequest> {
  const res = await requestJson<{ claim: ClaimRequest }>('/api/claims', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data.claim;
}

export async function listMyClaims(): Promise<{
  submittedClaims: ClaimRequest[];
  receivedClaims: ClaimSummaryForParticipant[];
}> {
  const res = await requestJson<{
    submittedClaims: ClaimRequest[];
    receivedClaims: ClaimSummaryForParticipant[];
  }>('/api/claims');
  return res.data;
}

export async function fetchClaimDetail(claimId: string): Promise<
  | { role: 'claimant' | 'admin'; claim: ClaimRequest }
  | { role: 'finder'; claimSummary: ClaimSummaryForParticipant }
> {
  const res = await requestJson<
    | { role: 'claimant' | 'admin'; claim: ClaimRequest }
    | { role: 'finder'; claimSummary: ClaimSummaryForParticipant }
  >(`/api/claims/${encodeURIComponent(claimId)}`);
  return res.data;
}

export async function fetchClaimMessages(claimId: string): Promise<ClaimMessage[]> {
  const res = await requestJson<ClaimMessage[]>(
    `/api/claims/${encodeURIComponent(claimId)}/messages`,
  );
  return res.data;
}

export async function sendClaimMessage(claimId: string, body: string): Promise<ClaimMessage> {
  const res = await requestJson<{ message: ClaimMessage }>(
    `/api/claims/${encodeURIComponent(claimId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ body }),
    },
  );
  return res.data.message;
}

export async function withdrawClaim(claimId: string): Promise<ClaimRequest> {
  const res = await requestJson<{ claim: ClaimRequest }>(
    `/api/claims/${encodeURIComponent(claimId)}/withdraw`,
    { method: 'POST' },
  );
  return res.data.claim;
}

export async function fetchHandover(claimId: string): Promise<HandoverRecord> {
  const res = await requestJson<{ handover: HandoverRecord }>(
    `/api/claims/${encodeURIComponent(claimId)}/handover`,
  );
  return res.data.handover;
}

export async function confirmHandover(
  claimId: string,
  input: HandoverConfirmationInput,
): Promise<{ handover: HandoverRecord; itemReturned: boolean }> {
  const res = await requestJson<{ handover: HandoverRecord; itemReturned: boolean }>(
    `/api/claims/${encodeURIComponent(claimId)}/handover/confirm`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
  return res.data;
}

export async function submitAbuseReport(input: CreateAbuseReportInput): Promise<AbuseReport> {
  const res = await requestJson<{ report: AbuseReport }>('/api/abuse-reports', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data.report;
}
