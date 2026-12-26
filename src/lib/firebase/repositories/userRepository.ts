import 'server-only';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import type {
  NotificationRecord,
  NotificationRepository,
  PaginatedResult,
  UserProfile,
} from '@/types';

export const firestoreNotificationRepository: NotificationRepository = {
  async listForUser(
    recipientUid: string,
    options?: { unreadOnly?: boolean; cursor?: string; limit?: number }
  ): Promise<PaginatedResult<NotificationRecord>> {
    const db = getAdminDb();
    const limit = Math.min(options?.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    let q: FirebaseFirestore.Query = db
      .collection('notifications')
      .where('recipientUid', '==', recipientUid)
      .orderBy('createdAt', 'desc');

    if (options?.unreadOnly) {
      q = q.where('read', '==', false);
    }

    if (options?.cursor) {
      const cursorSnap = await db.collection('notifications').doc(options.cursor).get();
      if (cursorSnap.exists) q = q.startAfter(cursorSnap);
    }

    const snap = await q.limit(limit + 1).get();
    const docs = snap.docs.slice(0, limit);
    return {
      items: docs.map((d) => d.data() as NotificationRecord),
      nextCursor: snap.docs.length > limit ? docs[docs.length - 1]?.id ?? null : null,
    };
  },

  async markRead(notificationId: string, recipientUid: string): Promise<void> {
    const db = getAdminDb();
    const ref = db.collection('notifications').doc(notificationId);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.recipientUid !== recipientUid) {
      return;
    }
    await ref.update({ read: true, readAt: new Date().toISOString() });
  },
};

export async function listUsersForAdmin(options?: {
  role?: string;
  status?: string;
  limit?: number;
  cursor?: string;
}): Promise<PaginatedResult<UserProfile>> {
  const db = getAdminDb();
  const limit = Math.min(options?.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  let q: FirebaseFirestore.Query = db.collection('users').orderBy('createdAt', 'desc');

  // Apply at most one equality filter in Firestore so combined role + status
  // filters never trigger missing composite-index errors.
  const filterStatusInMemory = Boolean(options?.role && options?.status);
  if (options?.role) {
    q = q.where('role', '==', options.role);
  } else if (options?.status) {
    q = q.where('accountStatus', '==', options.status);
  }

  if (options?.cursor) {
    const cursorSnap = await db.collection('users').doc(options.cursor).get();
    if (cursorSnap.exists) q = q.startAfter(cursorSnap);
  }

  const fetchCap = filterStatusInMemory ? Math.min(250, Math.max(limit * 4, 100)) : limit + 1;
  const snap = await q.limit(fetchCap).get();
  let matchedDocs = snap.docs;
  if (filterStatusInMemory) {
    matchedDocs = matchedDocs.filter((d) => (d.data().accountStatus ?? 'active') === options?.status);
  }
  const docs = matchedDocs.slice(0, limit);
  const items = docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    const studentMeta = data.studentMeta as
      | { rollMasked?: string; department?: string; batchYear?: number }
      | null
      | undefined;
    return {
      uid: String(data.uid ?? d.id),
      role: data.role as UserProfile['role'],
      accountStatus: (data.accountStatus as UserProfile['accountStatus']) ?? 'active',
      displayName: String(data.displayName ?? ''),
      email: typeof data.email === 'string' ? data.email : null,
      emailVerified: Boolean(data.emailVerified),
      phoneLast4: typeof data.phoneLast4 === 'string' ? data.phoneLast4 : null,
      phoneVerified: Boolean(data.phoneVerified),
      studentMeta: studentMeta
        ? {
            rollMasked: String(studentMeta.rollMasked ?? '***'),
            department: String(studentMeta.department ?? ''),
            batchYear: Number(studentMeta.batchYear ?? 0),
          }
        : null,
      adminMeta: (data.adminMeta as UserProfile['adminMeta']) ?? null,
      notificationPrefs: data.notificationPrefs as UserProfile['notificationPrefs'],
      createdAt: String(data.createdAt ?? ''),
      updatedAt: String(data.updatedAt ?? ''),
      lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : null,
    } satisfies UserProfile;
  });

  return {
    items,
    nextCursor: matchedDocs.length > limit ? docs[docs.length - 1]?.id ?? null : null,
  };
}
