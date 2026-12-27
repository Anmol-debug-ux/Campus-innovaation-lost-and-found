import type { AuditMetadata, GeoPointDTO, TimestampISO } from './common';

export type ClaimStatus =
  | 'submitted'
  | 'under_review'
  | 'needs_info'
  | 'approved'
  | 'rejected'
  | 'handover_pending'
  | 'completed'
  | 'withdrawn'
  | 'flagged';

export interface OwnershipAnswer {
  prompt: string;
  answer: string;
}

export type SuspiciousSignalCode =
  | 'NEW_ACCOUNT_HIGH_VALUE'
  | 'REPEATED_REJECTIONS'
  | 'RAPID_CLAIM_AFTER_PUBLISH'
  | 'DUPLICATE_ANSWER_PATTERN'
  | 'PRIOR_ABUSE_STRIKES';

export interface SuspiciousClaimSignal {
  code: SuspiciousSignalCode;
  weight: number;
  summary: string;
}

export type ClaimWorkflowStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFICATION_FAILED'
  | 'VERIFICATION_PASSED'
  | 'PENDING_ADMIN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'READY_FOR_HANDOVER'
  | 'RETURNED'
  | 'CANCELLED';

export type ClaimFlowType = 'found_item_claim' | 'lost_item_offer';

export interface ClaimRequest extends AuditMetadata {
  id: string;
  itemId: string;
  relatedLostItemId: string | null;
  flowType?: ClaimFlowType;
  offerNote?: string | null;
  claimantUid: string;
  finderUid: string;
  answers: OwnershipAnswer[];
  evidencePaths: string[];
  status: ClaimStatus;
  workflowStatus?: ClaimWorkflowStatus;
  verificationPassed?: boolean;
  verificationAttemptsUsed?: number;
  verificationVersion?: number;
  needsManualReviewReason?: string | null;
  returnedAt?: TimestampISO | null;
  suspicionScore: number; // 0-100
  suspicionSignals: SuspiciousClaimSignal[];
  reviewedByUid: string | null;
  reviewNote: string | null;
}

/** Redacted view returned to a finder/custodian (never exposes claimant proof/answers). */
export interface ClaimSummaryForParticipant {
  id: string;
  itemId: string;
  flowType?: ClaimFlowType;
  status: ClaimStatus;
  workflowStatus?: ClaimWorkflowStatus;
  createdAt: TimestampISO;
  updatedAt: TimestampISO;
}

export interface CreateClaimInput {
  itemId: string;
  relatedLostItemId?: string | null;
  answers: OwnershipAnswer[];
  evidencePaths?: string[];
}

export interface ClaimMessage {
  id: string;
  claimId: string;
  senderUid: string;
  senderRoleLabel: 'claimant' | 'finder' | 'admin';
  body: string;
  redacted: boolean;
  createdAt: TimestampISO;
}

export type HandoverStatus =
  | 'scheduled'
  | 'awaiting_confirmation'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export interface HandoverRecord {
  id: string;
  claimId: string;
  itemId: string;
  claimantUid: string;
  custodianUid: string;
  meetingSpotLabel: string;
  meetingGeo: GeoPointDTO;
  directionsUrl: string;
  scheduledWindowStart: TimestampISO;
  scheduledWindowEnd: TimestampISO;
  claimantConfirmedAt: TimestampISO | null;
  custodianConfirmedAt: TimestampISO | null;
  adminWitnessUid: string | null;
  status: HandoverStatus;
}

export interface HandoverConfirmationInput {
  verificationCode: string;
  note?: string;
}

export type AbuseTargetType = 'item' | 'claim' | 'user' | 'message';

export type AbuseReason =
  | 'spam'
  | 'fake_listing'
  | 'harassment'
  | 'privacy_leak'
  | 'suspicious_claim'
  | 'inappropriate_content'
  | 'other';

export type AbuseStatus = 'open' | 'triaging' | 'resolved' | 'dismissed';

export interface AbuseReport {
  id: string;
  targetType: AbuseTargetType;
  targetId: string;
  reporterUid: string;
  reason: AbuseReason;
  details: string;
  status: AbuseStatus;
  handledByUid: string | null;
  resolutionNote: string | null;
  createdAt: TimestampISO;
  resolvedAt: TimestampISO | null;
}

export interface CreateAbuseReportInput {
  targetType: AbuseTargetType;
  targetId: string;
  reason: AbuseReason;
  details: string;
}
