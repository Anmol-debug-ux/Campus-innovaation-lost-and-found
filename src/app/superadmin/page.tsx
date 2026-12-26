import { redirect } from 'next/navigation';
import { SuperAdminConsole } from '@/components/admin/SuperAdminConsole';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap space-y-4">
        <h1 className="rounded-lg bg-red-900 p-4 text-3xl font-extrabold text-white">
          Super Admin Console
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
    redirect('/login/superadmin?next=/superadmin');
  }
  if (session.role !== 'super_admin') {
    redirect('/dashboard');
  }

  return (
    <div className="wrap space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-red-900 p-5 text-white">
        <div>
          <h1 className="text-3xl font-extrabold">Super Admin Console</h1>
          <p className="text-sm text-white/80">
            Admin privilege management and append-only audit log inspection.
          </p>
        </div>
        <LogoutButton />
      </div>
      <SuperAdminConsole />
    </div>
  );
}
