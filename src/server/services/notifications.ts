import 'server-only';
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
}

/**
 * Persists an in-app notification and optionally dispatches FCM web push
 * (automatically pruning invalid registration tokens).
 */
export async function sendNotification(input: SendNotificationInput): Promise<void> {
  if (!isAdminReady()) return;

  const db = getAdminDb();
  const ref = db.collection('notifications').doc();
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

  await ref.set(record);

  if (!channels.includes('push')) return;

  const userSnap = await db.collection('users').doc(input.recipientUid).get();
  const data = userSnap.data() as
    | { fcmTokens?: string[]; notificationPrefs?: { push?: boolean } }
    | undefined;
  const tokens = data?.fcmTokens ?? [];
  if (!data?.notificationPrefs?.push || tokens.length === 0) return;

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
}
