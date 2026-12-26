import 'server-only';
import crypto from 'node:crypto';
import { getAdminDb, getAdminMessaging, isAdminReady } from '@/lib/firebase/admin';
import type { NotificationChannel, NotificationRecord, NotificationType } from '@/types';

export interface SendNotificationInput {
  recipientUid: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl?: string | null;
  entityRef?: NotificationRecord['entityRef'];
  channels?: NotificationChannel[];
  /** Optional key guaranteeing at-most-once delivery per recipient+event. */
  dedupeKey?: string;
}

/**
 * Persists an in-app notification (with optional idempotent deduplication) and
 * optionally dispatches FCM web push (automatically pruning invalid registration tokens).
 */
export async function sendNotification(input: SendNotificationInput): Promise<boolean> {
  if (!isAdminReady()) return false;

  const db = getAdminDb();
  const docId = input.dedupeKey
    ? `ntf_${crypto.createHash('sha256').update(`${input.recipientUid}:${input.dedupeKey}`).digest('hex').slice(0, 24)}`
    : db.collection('notifications').doc().id;
  const ref = db.collection('notifications').doc(docId);
  const now = new Date().toISOString();
  const channels = input.channels ?? ['in_app', 'push'];

  const record: NotificationRecord = {
    id: ref.id,
    recipientUid: input.recipientUid,
    type: input.type,
    title: input.title,
    body: input.body,
    actionUrl: input.actionUrl ?? null,
    read: false,
    channels,
    entityRef: input.entityRef ?? null,
    createdAt: now,
    readAt: null,
  };

  if (input.dedupeKey) {
    try {
      await ref.create(record);
    } catch (err) {
      const code = (err as { code?: number | string })?.code;
      // Already exists (gRPC ALREADY_EXISTS = 6) — silently skip duplicate!
      if (code === 6 || code === 'already-exists') {
        return false;
      }
      throw err;
    }
  } else {
    await ref.set(record);
  }

  if (!channels.includes('push')) return true;

  const userSnap = await db.collection('users').doc(input.recipientUid).get();
  const data = userSnap.data() as
    | { fcmTokens?: string[]; notificationPrefs?: { push?: boolean } }
    | undefined;
  const tokens = data?.fcmTokens ?? [];
  if (!data?.notificationPrefs?.push || tokens.length === 0) return true;

  try {
    const response = await getAdminMessaging().sendEachForMulticast({
      tokens,
      notification: { title: input.title, body: input.body },
      data: {
        notificationId: ref.id,
        type: input.type,
        actionUrl: input.actionUrl ?? '/dashboard',
      },
    });

    const staleTokens: string[] = [];
    response.responses.forEach((r, idx) => {
      if (!r.success && tokens[idx]) {
        const code = r.error?.code;
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          staleTokens.push(tokens[idx]);
        }
      }
    });

    if (staleTokens.length > 0) {
      const remaining = tokens.filter((t) => !staleTokens.includes(t));
      await db.collection('users').doc(input.recipientUid).update({ fcmTokens: remaining });
    }
  } catch (err) {
    console.error('[LostLink FCM Error]', err instanceof Error ? err.message : 'Unknown error');
  }

  return true;
}

/**
 * Broadcasts an in-app notification to all active Admins & Super Admins.
 */
export async function notifyAdmins(
  input: Omit<SendNotificationInput, 'recipientUid'>
): Promise<number> {
  if (!isAdminReady()) return 0;
  const snap = await getAdminDb()
    .collection('users')
    .where('role', 'in', ['admin', 'super_admin'])
    .limit(50)
    .get();
  let sent = 0;
  await Promise.all(
    snap.docs
      .filter((d) => (d.data().accountStatus ?? 'active') !== 'disabled')
      .map(async (d) => {
        const ok = await sendNotification({ ...input, recipientUid: d.id }).catch(() => false);
        if (ok) sent += 1;
      })
  );
  return sent;
}
