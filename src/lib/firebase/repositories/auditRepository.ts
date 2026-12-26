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
    if (filters.from) q = q.where('createdAt', '>=', filters.from);
    if (filters.to) q = q.where('createdAt', '<=', filters.to);

    if (filters.cursor) {
      const cursorSnap = await db.collection('auditLogs').doc(filters.cursor).get();
      if (cursorSnap.exists) q = q.startAfter(cursorSnap);
    }

    const hasFacetFilter = Boolean(
      filters.actorUid || filters.actorRole || filters.action || filters.severity
    );
    const fetchCap = hasFacetFilter ? Math.min(300, Math.max(limit * 4, 100)) : limit + 1;
    const snap = await q.limit(fetchCap).get();
    let items = snap.docs.map((d) => d.data() as AuditLogEntry);

    if (filters.actorUid) items = items.filter((e) => e.actorUid === filters.actorUid);
    if (filters.actorRole) items = items.filter((e) => e.actorRole === filters.actorRole);
    if (filters.action) items = items.filter((e) => e.action === filters.action);
    if (filters.severity) items = items.filter((e) => e.severity === filters.severity);

    const page = items.slice(0, limit);
    return {
      items: page,
      nextCursor: items.length > limit ? page[page.length - 1]?.id ?? null : null,
    };
  },
};
