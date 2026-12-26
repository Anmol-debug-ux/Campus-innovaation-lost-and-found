import 'server-only';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { redactAuditSummary } from '@/server/security/piiScrubber';
import type { AuditFilterParams, AuditLogEntry, AuditRepository, PaginatedResult } from '@/types';

export const firestoreAuditRepository: AuditRepository = {
  async append(entry) {
    const db = getAdminDb();
    const ref = db.collection('auditLogs').doc();
    const record: AuditLogEntry = {
      ...entry,
      diffSummary: redactAuditSummary(entry.diffSummary),
      id: ref.id,
      createdAt: new Date().toISOString(),
    };
    await ref.set(record);
    return record;
  },

  async query(filters: AuditFilterParams): Promise<PaginatedResult<AuditLogEntry>> {
    const db = getAdminDb();
    const limit = Math.min(filters.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    let q: FirebaseFirestore.Query = db.collection('auditLogs').orderBy('createdAt', 'desc');

    if (filters.actorUid) q = q.where('actorUid', '==', filters.actorUid);
    if (filters.actorRole) q = q.where('actorRole', '==', filters.actorRole);
    if (filters.action) q = q.where('action', '==', filters.action);
    if (filters.severity) q = q.where('severity', '==', filters.severity);
    if (filters.from) q = q.where('createdAt', '>=', filters.from);
    if (filters.to) q = q.where('createdAt', '<=', filters.to);

    if (filters.cursor) {
      const cursorSnap = await db.collection('auditLogs').doc(filters.cursor).get();
      if (cursorSnap.exists) q = q.startAfter(cursorSnap);
    }

    const snap = await q.limit(limit + 1).get();
    const docs = snap.docs.slice(0, limit);
    return {
      items: docs.map((d) => d.data() as AuditLogEntry),
      nextCursor: snap.docs.length > limit ? docs[docs.length - 1]?.id ?? null : null,
    };
  },
};
