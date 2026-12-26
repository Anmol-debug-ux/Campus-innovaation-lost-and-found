import { firestoreAuditRepository } from '@/lib/firebase/repositories';
import { requireRole } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import type { AuditAction, AuditSeverity, UserRole } from '@/types';

export async function GET(request: Request) {
  const requestId = makeRequestId();
  try {
    await requireRole(['super_admin'], request);
    const url = new URL(request.url);
    const result = await firestoreAuditRepository.query({
      actorUid: url.searchParams.get('actorUid') ?? undefined,
      actorRole: (url.searchParams.get('actorRole') as UserRole | 'system' | 'anonymous') || undefined,
      action: (url.searchParams.get('action') as AuditAction) || undefined,
      severity: (url.searchParams.get('severity') as AuditSeverity) || undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      cursor: url.searchParams.get('cursor') ?? undefined,
      limit: Number(url.searchParams.get('limit') ?? 25) || 25,
    });

    return okResponse(result.items, {
      requestId,
      meta: { nextCursor: result.nextCursor },
    });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
