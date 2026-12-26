import { redirect } from 'next/navigation';
import { NotificationsClient } from '@/components/notifications/NotificationsClient';
import { isAdminReady } from '@/lib/firebase/admin';
import { firestoreNotificationRepository } from '@/lib/firebase/repositories';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap">
        <p className="bento text-sm text-slate-600">
          Connect the dedicated LostLink Firebase project to view notifications.
        </p>
      </div>
    );
  }
  const session = await getOptionalSession();
  if (!session) redirect('/login/student?next=/notifications');

  const res = await firestoreNotificationRepository.listForUser(session.uid, { limit: 50 });
  return <NotificationsClient initialNotifications={res.items} />;
}
