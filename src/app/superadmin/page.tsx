import { redirect } from 'next/navigation';
import { AdminConsole } from '@/components/admin/AdminConsole';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { Badge } from '@/components/ui';
import { isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap space-y-4">
        <h1 className="rounded-lg bg-navy p-4 text-3xl font-extrabold text-white">
          Super Admin Panel
        </h1>
        <p className="tag text-sm text-navy/80">
          Server-side Firebase Admin credentials are not configured yet.
        </p>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) redirect('/login/superadmin?next=/superadmin');
  if (session.role !== 'super_admin') redirect('/dashboard');

  return (
    <div className="wrap space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-navy p-5 text-white">
        <div className="space-y-1">
          <Badge text="Super Admin" tone="danger" />
          <h1 className="text-3xl font-extrabold">Super Admin Panel</h1>
          <p className="text-sm text-white/75">
            Same unified console as Admin, plus assigning/revoking Admin privileges and viewing immutable audit logs.
          </p>
        </div>
        <LogoutButton />
      </div>
      <AdminConsole isSuperAdmin />
    </div>
  );
}
