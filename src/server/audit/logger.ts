import 'server-only';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { hashIpAddress } from '@/server/security/rollNumber';
import { redactAuditSummary } from '@/server/security/piiScrubber';
import type { AuditAction, AuditLogEntry, AuditSeverity, UserRole } from '@/types';

export interface WriteAuditInput {
  actorUid: string | null;
  actorRole: UserRole | 'system' | 'anonymous';
  action: AuditAction;
  severity: AuditSeverity;
  targetType: AuditLogEntry['targetType'];
  targetId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  diffSummary?: Record<string, unknown> | null;
  requestId: string;
}

/**
 * Appends an immutable, redacted audit entry to `auditLogs`.
 * Never throws out of request teardown if logging is unavailable in unconfigured dev.
 */
export async function writeAuditLog(input: WriteAuditInput): Promise<void> {
  if (!isAdminReady()) {
    return;
  }

  try {
    const db = getAdminDb();
    const docRef = db.collection('auditLogs').doc();
    const entry = {
      id: docRef.id,
      actorUid: input.actorUid,
      actorRole: input.actorRole,
      action: input.action,
      severity: input.severity,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      ipHash: input.ip ? hashIpAddress(input.ip) : null,
      userAgentSummary: input.userAgent ? input.userAgent.slice(0, 120) : null,
      diffSummary: redactAuditSummary(input.diffSummary),
      requestId: input.requestId,
      createdAt: new Date().toISOString(),
    };
    await docRef.set(entry);
  } catch (err) {
    console.error(
      `[LostLink Audit Error ${input.requestId}]`,
      err instanceof Error ? err.message : 'Unknown error'
    );
  }
}
