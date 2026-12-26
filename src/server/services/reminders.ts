import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import { notifyAdmins, sendNotification } from '@/server/services/notifications';
import type { ClaimRequest, PrivateItemDetails, PublicItemReport } from '@/types';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface ReminderRunSummary {
  claimsPending24h: number;
  foundUnclaimed7d: number;
  foundUnclaimed15d: number;
  lostInactive30d: number;
  ranAt: string;
}

/**
 * Evaluates scheduled reminder rules safely and idempotently (via notification dedupeKey).
 * NEVER deletes reports, NEVER marks items returned, and NEVER closes claims automatically.
 */
export async function runAutomatedReminders(nowMs = Date.now()): Promise<ReminderRunSummary> {
  const db = getAdminDb();
  const [claimsSnap, itemsSnap] = await Promise.all([
    db.collection('claims').limit(200).get(),
    db.collection('itemsPublic').limit(300).get(),
  ]);

  let claimsPending24h = 0;
  let foundUnclaimed7d = 0;
  let foundUnclaimed15d = 0;
  let lostInactive30d = 0;

  // 1. Claims pending review for >= 24 hours -> Admin reminder
  for (const doc of claimsSnap.docs) {
    const c = doc.data() as ClaimRequest;
    const isPending =
      c.workflowStatus === 'PENDING_ADMIN_REVIEW' ||
      c.status === 'submitted' ||
      c.status === 'under_review' ||
      c.status === 'flagged';
    if (!isPending) continue;
    const ageMs = nowMs - Date.parse(c.createdAt);
    if (ageMs >= 24 * HOUR_MS) {
      const sent = await notifyAdmins({
        type: 'reminder',
        title: 'Reminder: claim pending >24h',
        body: `Claim ${c.id.slice(0, 8)} on item ${c.itemId.slice(0, 8)} has waited over 24 hours for review.`,
        actionUrl: '/admin',
        entityRef: { type: 'claim', id: c.id },
        dedupeKey: `rem_claim24h:${c.id}`,
        channels: ['in_app'],
      });
      if (sent > 0) claimsPending24h += 1;
    }
  }

  // 2–4. Item age reminders (never auto-close or auto-delete)
  for (const doc of itemsSnap.docs) {
    const item = doc.data() as PublicItemReport;
    if (item.status === 'returned' || item.status === 'archived' || item.status === 'rejected') {
      continue;
    }
    const ageMs = nowMs - Date.parse(item.createdAt);
    if (Number.isNaN(ageMs)) continue;

    if (item.kind === 'found' && ageMs >= 15 * DAY_MS) {
      const sent = await notifyAdmins({
        type: 'reminder',
        title: 'Reminder: found item unclaimed 15+ days',
        body: `"${item.name}" (${item.reportCode ?? item.id}) at ${item.locationLabel} needs review or follow-up.`,
        actionUrl: '/admin',
        entityRef: { type: 'item', id: item.id },
        dedupeKey: `rem_found15d:${item.id}`,
        channels: ['in_app'],
      });
      if (sent > 0) foundUnclaimed15d += 1;
    } else if (item.kind === 'found' && ageMs >= 7 * DAY_MS) {
      const privSnap = await db.collection('itemsPrivate').doc(item.id).get();
      const ownerUid = (privSnap.data() as PrivateItemDetails | undefined)?.reporterUid;
      if (ownerUid) {
        const ok = await sendNotification({
          recipientUid: ownerUid,
          type: 'reminder',
          title: 'Availability check: found item (7 days)',
          body: `Is "${item.name}" still safely with you or at the campus desk? Reply via your dashboard if custody changed.`,
          actionUrl: `/item/${item.id}`,
          entityRef: { type: 'item', id: item.id },
          dedupeKey: `rem_found7d:${item.id}`,
          channels: ['in_app'],
        });
        if (ok) foundUnclaimed7d += 1;
      }
    } else if (item.kind === 'lost' && ageMs >= 30 * DAY_MS) {
      const privSnap = await db.collection('itemsPrivate').doc(item.id).get();
      const ownerUid = (privSnap.data() as PrivateItemDetails | undefined)?.reporterUid;
      if (ownerUid) {
        const ok = await sendNotification({
          recipientUid: ownerUid,
          type: 'reminder',
          title: 'Still looking for this item? (30 days)',
          body: `Your lost report "${item.name}" has been active for 30 days. You can archive it if recovered.`,
          actionUrl: `/item/${item.id}`,
          entityRef: { type: 'item', id: item.id },
          dedupeKey: `rem_lost30d:${item.id}`,
          channels: ['in_app'],
        });
        if (ok) lostInactive30d += 1;
      }
    }
  }

  return {
    claimsPending24h,
    foundUnclaimed7d,
    foundUnclaimed15d,
    lostInactive30d,
    ranAt: new Date(nowMs).toISOString(),
  };
}
