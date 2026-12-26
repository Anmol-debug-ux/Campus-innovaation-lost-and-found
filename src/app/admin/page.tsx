import { redirect } from 'next/navigation';
import { AdminConsole } from '@/components/admin/AdminConsole';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { Badge } from '@/components/ui';
import { isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap space-y-4">
        <h1 className="rounded-lg bg-navy p-4 text-3xl font-extrabold text-white">
          Admin Console
        </h1>
        <p className="tag text-sm text-navy/80">
          Server-side Firebase Admin credentials are not configured yet.
        </p>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) redirect('/login/admin?next=/admin');
  if (session.role !== 'admin' && session.role !== 'super_admin') {
    redirect('/dashboard');
  }

  const isSuper = session.role === 'super_admin';

  return (
    <div className="wrap space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-navy p-5 text-white">
        <div className="space-y-1">
          <Badge text={isSuper ? 'Super Admin' : 'Admin'} tone={isSuper ? 'danger' : 'found'} />
          <h1 className="text-3xl font-extrabold">
            {isSuper ? 'Super Admin Panel' : 'Admin Panel'}
          </h1>
          <p className="text-sm text-white/75">
            {isSuper
              ? 'Manage members, review all requests, assign/revoke Admins, and inspect immutable audit logs.'
              : 'Add student members and review registration requests, item reports, claims, and abuse reports.'}
          </p>
        </div>
        <LogoutButton />
      </div>
      <AdminConsole isSuperAdmin={isSuper} />
    </div>
  );
}
