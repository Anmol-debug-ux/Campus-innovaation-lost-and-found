import { redirect } from 'next/navigation';
import { AdminConsole } from '@/components/admin/AdminConsole';
import { LogoutButton } from '@/components/auth/LogoutButton';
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
          Server-side Firebase Admin credentials are not configured yet. Access control is
          fail-closed until configured.
        </p>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) {
    redirect('/login/admin?next=/admin');
  }
  if (session.role !== 'admin' && session.role !== 'super_admin') {
    redirect('/dashboard');
  }

  return (
    <div className="wrap space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-navy p-5 text-white">
        <div>
          <h1 className="text-3xl font-extrabold">Admin Console</h1>
          <p className="text-sm text-white/75">
            All actions are server-verified via Firebase Custom Claims and recorded in audit logs.
          </p>
        </div>
        <LogoutButton />
      </div>
      <AdminConsole />
    </div>
  );
}
