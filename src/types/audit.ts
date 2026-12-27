import type { TimestampISO } from './common';
import type { UserRole } from './auth';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export type AuditAction =
  | 'auth.student_login_success'
  | 'auth.student_login_failed'
  | 'auth.otp_verified'
  | 'auth.recovery_requested'
  | 'auth.password_reset'
  | 'auth.logout_all_devices'
  | 'user.student_created'
  | 'user.status_changed'
  | 'user.deleted'
  | 'registration.reviewed'
  | 'admin.granted'
  | 'admin.permissions_updated'
  | 'admin.revoked'
  | 'item.submitted'
  | 'item.moderated'
  | 'item.archived'
  | 'verification.updated'
  | 'verification.passed'
  | 'verification.failed'
  | 'verification.locked'
  | 'claim.decision'
  | 'claim.cancelled'
  | 'claim.flagged_suspicious'
  | 'lost_offer.created'
  | 'qr.generated'
  | 'qr.revoked'
  | 'qr.scan_failed'
  | 'handover.scheduled'
  | 'handover.completed'
  | 'handover.qr_completed'
  | 'match.identified'
  | 'reminder.sent'
  | 'abuse.resolved'
  | 'security.rate_limited'
  | 'security.app_check_failed';

export interface AuditLogEntry {
  id: string;
  actorUid: string | null;
  actorRole: UserRole | 'system' | 'anonymous';
  action: AuditAction;
  severity: AuditSeverity;
  targetType: 'user' | 'registration' | 'item' | 'claim' | 'handover' | 'abuse_report' | 'auth' | 'system';
  targetId: string | null;
  ipHash: string | null;
  userAgentSummary: string | null;
  /** Strictly redacted — never store passwords, raw roll numbers, OTPs, or secrets. */
  diffSummary: Record<string, unknown> | null;
  requestId: string;
  createdAt: TimestampISO;
}

export interface AuditFilterParams {
  actorUid?: string;
  actorRole?: UserRole | 'system' | 'anonymous';
  action?: AuditAction;
  severity?: AuditSeverity;
  from?: TimestampISO;
  to?: TimestampISO;
  cursor?: string;
  limit?: number;
}
