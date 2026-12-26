import { getAdminDb } from '@/lib/firebase/admin';
import { adminModerateItemSchema } from '@/lib/validation/schemas';
import { writeAuditLog } from '@/server/audit/logger';
import { requireAdminPermission } from '@/server/auth/session';
import { generateMatchCandidates } from '@/server/matching/engine';
import { sendNotification } from '@/server/services/notifications';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { PUBLIC_VISIBLE_STATUSES, type ItemStatus, type PublicItemReport } from '@/types';

const STATUS_MAP: Record<'approve' | 'reject' | 'flag' | 'archive', ItemStatus> = {
  approve: 'approved',
  reject: 'rejected',
  flag: 'flagged',
  archive: 'archived',
};

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('items:moderate', request);
    const { id } = await context.params;
    const parsed = adminModerateItemSchema.parse(await request.json());

    const db = getAdminDb();
    const pubRef = db.collection('itemsPublic').doc(id);
    const privRef = db.collection('itemsPrivate').doc(id);
    const [pubSnap, privSnap] = await Promise.all([pubRef.get(), privRef.get()]);

    if (!pubSnap.exists) {
      throw new AppError('NOT_FOUND', 'Item report not found.');
    }

    const nextStatus = STATUS_MAP[parsed.decision];
    const now = new Date().toISOString();

    const batch = db.batch();
    batch.update(pubRef, {
      status: nextStatus,
      updatedAt: now,
      ...(parsed.decision === 'approve' ? { approvedAt: now } : {}),
    });
    if (privSnap.exists) {
      batch.update(privRef, {
        moderationNote: parsed.note ?? null,
        reviewedByUid: session.uid,
      });
    }
    await batch.commit();

    let matchCount = 0;
    const reporterUid = privSnap.data()?.reporterUid as string | undefined;

    if (parsed.decision === 'approve') {
      const target = { ...(pubSnap.data() as PublicItemReport), status: 'approved' as const };
      const oppositeKind = target.kind === 'lost' ? 'found' : 'lost';
      const poolSnap = await db
        .collection('itemsPublic')
        .where('kind', '==', oppositeKind)
        .where('status', 'in', [...PUBLIC_VISIBLE_STATUSES])
        .limit(100)
        .get();
      const pool = poolSnap.docs.map((d) => d.data() as PublicItemReport);
      const matches = generateMatchCandidates(target, pool, { minScore: 40, limit: 10 });

      if (matches.length > 0) {
        const matchBatch = db.batch();
        for (const m of matches) {
          matchBatch.set(db.collection('matches').doc(m.id), m, { merge: true });
        }
        await matchBatch.commit();
        matchCount = matches.length;

        // Notify both Lost and Found report owners for credible matches (deduplicated!).
        const credible = matches.filter((m) => m.score >= 50).slice(0, 5);
        await Promise.all(
          credible.map(async (m) => {
            const otherId = target.kind === 'lost' ? m.foundItemId : m.lostItemId;
            const otherPriv = await db.collection('itemsPrivate').doc(otherId).get();
            const otherOwnerUid = otherPriv.data()?.reporterUid as string | undefined;
            const otherItem = pool.find((p) => p.id === otherId);

            await writeAuditLog({
              actorUid: session.uid,
              actorRole: 'system',
              action: 'match.identified',
              severity: 'info',
              targetType: 'item',
              targetId: m.id,
              ip: getClientIp(request),
              diffSummary: { score: m.score, confidence: m.confidence },
              requestId,
            });

            if (reporterUid) {
              await sendNotification({
                recipientUid: reporterUid,
                type: 'match_suggested',
                title: `Possible match (${m.score}%) found`,
                body: otherItem
                  ? `"${otherItem.name}" at ${otherItem.locationLabel} may match your report. Suggestion only — verify ownership to claim.`
                  : `A ${m.confidence}-confidence match candidate was found for your report.`,
                actionUrl: `/item/${otherId}`,
                entityRef: { type: 'match', id: m.id },
                dedupeKey: `match:${m.id}:${reporterUid}`,
                channels: ['in_app'],
              }).catch(() => false);
            }
            if (otherOwnerUid && otherOwnerUid !== reporterUid) {
              await sendNotification({
                recipientUid: otherOwnerUid,
                type: 'match_suggested',
                title: `Possible match (${m.score}%) found`,
                body: `"${target.name}" at ${target.locationLabel} may match your report. Check details before proceeding.`,
                actionUrl: `/item/${target.id}`,
                entityRef: { type: 'match', id: m.id },
                dedupeKey: `match:${m.id}:${otherOwnerUid}`,
                channels: ['in_app'],
              }).catch(() => false);
            }
          })
        );
      }

      if (reporterUid) {
        await sendNotification({
          recipientUid: reporterUid,
          type: 'item_approved',
          title: 'Report approved',
          body:
            matchCount > 0
              ? `Your report "${target.name}" is live with ${matchCount} suggested match(es).`
              : `Your report "${target.name}" is now visible on LostLink.`,
          actionUrl: `/item/${id}`,
          entityRef: { type: 'item', id },
        });
      }
    } else if (parsed.decision === 'reject' && reporterUid) {
      await sendNotification({
        recipientUid: reporterUid,
        type: 'item_rejected',
        title: 'Report needs updates',
        body: parsed.note
          ? `Your report was rejected: ${parsed.note}`
          : 'Your report could not be approved. Please review our posting guidelines.',
        actionUrl: '/dashboard',
        entityRef: { type: 'item', id },
      });
    }

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: parsed.decision === 'archive' ? 'item.archived' : 'item.moderated',
      severity: 'info',
      targetType: 'item',
      targetId: id,
      ip: getClientIp(request),
      diffSummary: { decision: parsed.decision, nextStatus, matchCount },
      requestId,
    });

    return okResponse({ id, status: nextStatus, matchCount }, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
