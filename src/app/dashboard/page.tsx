import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { Badge } from '@/components/ui';
import { ROLE_LABELS } from '@/config/constants';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';
import { firestoreNotificationRepository } from '@/lib/firebase/repositories';
import { getOptionalSession, loadSafeUserProfile } from '@/server/auth/session';
import type { PublicItemReport } from '@/types';

export const dynamic = 'force-dynamic';

async function loadMyReports(uid: string): Promise<PublicItemReport[]> {
  const db = getAdminDb();
  const privSnap = await db
    .collection('itemsPrivate')
    .where('reporterUid', '==', uid)
    .limit(20)
    .get();
  if (privSnap.empty) return [];
  const pubSnaps = await Promise.all(
    privSnap.docs.map((d) => db.collection('itemsPublic').doc(d.id).get())
  );
  return pubSnaps
    .filter((s) => s.exists)
    .map((s) => s.data() as PublicItemReport)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export default async function DashboardPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap space-y-4">
        <h1 className="text-3xl font-extrabold">Dashboard</h1>
        <div className="tag text-sm text-navy/80">
          Firebase Admin SDK is not connected yet.
        </div>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) {
    redirect('/login/student?next=/dashboard');
  }

  const [profile, notifications, myReports] = await Promise.all([
    loadSafeUserProfile(session.uid),
    firestoreNotificationRepository.listForUser(session.uid, { limit: 10 }),
    loadMyReports(session.uid).catch(() => []),
  ]);

  return (
    <div className="wrap space-y-6">
      <div className="bento flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Badge text={ROLE_LABELS[session.role]} tone="warning" />
          <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">
            {profile?.displayName ?? 'Your dashboard'}
          </h1>
          <p className="text-xs text-slate-500">
            Status: <strong className="text-navy">{profile?.accountStatus ?? 'active'}</strong>
            {profile?.studentMeta ? ` · Roll ${profile.studentMeta.rollMasked}` : ''}
            {profile?.phoneVerified ? ' · Mobile OTP verified' : ''}
            {profile?.emailVerified ? ' · Email verified' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(session.role === 'admin' || session.role === 'super_admin') && (
            <Link href="/admin" className="btn text-xs">
              Admin Panel
            </Link>
          )}
          {session.role === 'super_admin' && (
            <Link href="/superadmin" className="btn-accent text-xs">
              Super Admin Panel
            </Link>
          )}
          <LogoutButton />
          <LogoutButton allDevices />
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-4">
        <Link href="/report/lost" className="tag">
          <h2 className="text-base font-semibold">Report lost item</h2>
          <p className="mt-1 text-xs text-slate-500">Post a protected lost report.</p>
        </Link>
        <Link href="/report/found" className="tag">
          <h2 className="text-base font-semibold">Report found item</h2>
          <p className="mt-1 text-xs text-slate-500">Add a hidden Q&amp;A check.</p>
        </Link>
        <Link href="/claims" className="tag">
          <h2 className="text-base font-semibold">Claims &amp; QR</h2>
          <p className="mt-1 text-xs text-slate-500">Track verification, chat &amp; QR.</p>
        </Link>
        <Link href="/handover/scan" className="tag border-amber-300/60 bg-amber-50/40">
          <h2 className="text-base font-semibold text-amber-950">Scan Handover QR</h2>
          <p className="mt-1 text-xs text-amber-900/75">Finder camera verification.</p>
        </Link>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">My reports</h2>
        {myReports.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {myReports.map((item) => (
              <Link key={item.id} href={`/item/${item.id}`} className="bento-hover flex items-center gap-3.5">
                {item.photoUrls?.[0]?.url && (
                  // eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API
                  <img
                    src={item.photoUrls[0].url}
                    alt={item.photoUrls[0].alt || item.name}
                    className="h-14 w-14 shrink-0 rounded-2xl border border-navy/[0.06] object-cover"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge text={item.kind} />
                    <Badge text={item.status} tone={item.status === 'approved' ? 'success' : 'warning'} />
                  </div>
                  <h3 className="mt-1.5 truncate font-semibold text-navy">{item.name}</h3>
                  <p className="text-[11px] text-slate-500">
                    {item.locationLabel} · {item.eventDate}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p className="tag text-sm text-navy/70">You have not posted any reports yet.</p>
        )}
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
