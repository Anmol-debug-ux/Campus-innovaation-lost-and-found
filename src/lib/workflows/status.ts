import type {
  AbuseStatus,
  ClaimStatus,
  HandoverStatus,
  ItemStatus,
  UpdateItemInput,
} from '@/types';

const ITEM_TRANSITIONS: Record<ItemStatus, readonly ItemStatus[]> = {
  pending_review: ['approved', 'rejected', 'flagged', 'archived'],
  approved: ['matched', 'claim_pending', 'pending_review', 'flagged', 'archived'],
  matched: ['claim_pending', 'approved', 'pending_review', 'flagged', 'archived'],
  claim_pending: ['handover_pending', 'approved', 'matched', 'flagged', 'archived'],
  handover_pending: ['claimed', 'returned', 'approved', 'flagged'],
  claimed: ['returned', 'archived'],
  returned: ['archived'],
  rejected: ['pending_review', 'archived'],
  flagged: ['approved', 'rejected', 'pending_review', 'archived'],
  archived: [],
};

const CLAIM_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  submitted: ['under_review', 'needs_info', 'approved', 'rejected', 'withdrawn', 'flagged'],
  under_review: ['needs_info', 'approved', 'rejected', 'withdrawn', 'flagged'],
  needs_info: ['submitted', 'under_review', 'rejected', 'withdrawn', 'flagged'],
  approved: ['handover_pending', 'completed', 'rejected', 'flagged'],
  handover_pending: ['completed', 'flagged', 'rejected'],
  flagged: ['under_review', 'needs_info', 'approved', 'rejected', 'withdrawn'],
  rejected: [],
  completed: [],
  withdrawn: [],
};

const HANDOVER_TRANSITIONS: Record<HandoverStatus, readonly HandoverStatus[]> = {
  scheduled: ['awaiting_confirmation', 'completed', 'cancelled', 'disputed'],
  awaiting_confirmation: ['completed', 'cancelled', 'disputed'],
  completed: [],
  cancelled: [],
  disputed: ['awaiting_confirmation', 'completed', 'cancelled'],
};

const ABUSE_TRANSITIONS: Record<AbuseStatus, readonly AbuseStatus[]> = {
  open: ['triaging', 'resolved', 'dismissed'],
  triaging: ['resolved', 'dismissed'],
  resolved: [],
  dismissed: [],
};

export const CLAIM_PRE_APPROVAL_STATUSES: ReadonlySet<ClaimStatus> = new Set([
  'submitted',
  'under_review',
  'needs_info',
  'flagged',
]);

export const HANDOVER_VISIBLE_CLAIM_STATUSES: ReadonlySet<ClaimStatus> = new Set([
  'approved',
  'handover_pending',
  'completed',
]);

export const UNCLAIMED_ITEM_DELETABLE_STATUSES: ReadonlySet<ItemStatus> = new Set([
  'pending_review',
  'approved',
  'matched',
  'rejected',
  'flagged',
]);

export function canTransitionItemStatus(from: ItemStatus, to: ItemStatus): boolean {
  return ITEM_TRANSITIONS[from].includes(to);
}

export function canTransitionClaimStatus(from: ClaimStatus, to: ClaimStatus): boolean {
  return CLAIM_TRANSITIONS[from].includes(to);
}

export function canTransitionHandoverStatus(from: HandoverStatus, to: HandoverStatus): boolean {
  return HANDOVER_TRANSITIONS[from].includes(to);
}

export function canTransitionAbuseStatus(from: AbuseStatus, to: AbuseStatus): boolean {
  return ABUSE_TRANSITIONS[from].includes(to);
}

/**
 * Edits to material public fields on an already-approved item trigger
 * re-moderation (`pending_review`) per `docs/API_CONTRACT.md`.
 */
export function isMaterialItemEdit(patch: UpdateItemInput): boolean {
  return (
    patch.name !== undefined ||
    patch.category !== undefined ||
    patch.publicDescription !== undefined ||
    patch.photos !== undefined ||
    patch.campusLocationId !== undefined ||
    patch.eventDate !== undefined ||
    patch.attributes !== undefined
  );
}

export function canClaimItemStatus(status: ItemStatus): boolean {
  return status === 'approved' || status === 'matched' || status === 'claim_pending';
}

export function canWithdrawClaimStatus(status: ClaimStatus): boolean {
  return (
    status === 'submitted' ||
    status === 'under_review' ||
    status === 'needs_info' ||
    status === 'flagged'
  );
}

export function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}
