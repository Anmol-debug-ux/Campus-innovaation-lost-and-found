import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { Badge } from '@/components/ui';
import { ROLE_LABELS } from '@/config/constants';
import { isAdminReady } from '@/lib/firebase/admin';
import { firestoreNotificationRepository } from '@/lib/firebase/repositories';
import { getOptionalSession, loadSafeUserProfile } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap space-y-4">
        <h1 className="text-3xl font-extrabold">Dashboard</h1>
        <div className="tag text-sm text-navy/80">
          Firebase Admin SDK is not connected yet. Add your dedicated LostLink Firebase
          credentials in <code>.env.local</code> to enable authenticated dashboards.
        </div>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) {
    redirect('/login/student?next=/dashboard');
  }

  const [profile, notifications] = await Promise.all([
    loadSafeUserProfile(session.uid),
    firestoreNotificationRepository.listForUser(session.uid, { limit: 10 }),
  ]);

  return (
    <div className="wrap space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge text={ROLE_LABELS[session.role]} tone="found" />
          <h1 className="mt-2 text-3xl font-extrabold">
            {profile?.displayName ?? 'Your dashboard'}
          </h1>
          <p className="text-sm text-navy/70">
            Account status: <strong>{profile?.accountStatus ?? 'active'}</strong>
            {profile?.studentMeta ? ` · Roll ${profile.studentMeta.rollMasked}` : ''}
            {profile?.phoneVerified ? ' · Mobile OTP verified' : ''}
            {profile?.emailVerified ? ' · Email verified' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(session.role === 'admin' || session.role === 'super_admin') && (
            <Link href="/admin" className="btn text-sm">
              Admin Console
            </Link>
          )}
          {session.role === 'super_admin' && (
            <Link href="/superadmin" className="btn bg-red-900 text-sm hover:bg-red-800">
              Super Admin
            </Link>
          )}
          <LogoutButton />
          <LogoutButton allDevices />
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Link href="/report/lost" className="tag hover:border-blue">
          <h2 className="text-lg font-bold">Report lost item</h2>
          <p className="mt-1 text-sm text-navy/70">Post a protected lost report.</p>
        </Link>
        <Link href="/report/found" className="tag hover:border-blue">
          <h2 className="text-lg font-bold">Report found item</h2>
          <p className="mt-1 text-sm text-navy/70">Help return an item safely.</p>
        </Link>
        <Link href="/claims" className="tag hover:border-blue">
          <h2 className="text-lg font-bold">Claims & handovers</h2>
          <p className="mt-1 text-sm text-navy/70">Track verification and meeting desks.</p>
        </Link>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Notifications</h2>
        {notifications.items.length > 0 ? (
          <div className="space-y-2">
            {notifications.items.map((n) => (
              <div key={n.id} className="tag">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{n.title}</h3>
                  {!n.read && <Badge text="unread" tone="warning" />}
                </div>
                <p className="mt-1 text-sm text-navy/75">{n.body}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="tag text-sm text-navy/70">You have no notifications yet.</p>
        )}
      </section>
    </div>
  );
}
