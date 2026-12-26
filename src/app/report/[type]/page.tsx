import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { ReportForm } from '@/components/reports/ReportForm';
import { isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function ReportTypePage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (type !== 'lost' && type !== 'found') {
    notFound();
  }

  if (!isAdminReady()) {
    return (
      <div className="wrap max-w-lg space-y-4">
        <div className="bento space-y-3 text-center">
          <h1 className="font-display text-2xl font-light text-navy">
            Sign in required
          </h1>
          <p className="text-xs text-slate-500">
            Connect the dedicated LostLink Firebase project before submitting {type} reports.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <Link href={`/login/student?next=/report/${type}`} className="btn text-xs">
              Log in
            </Link>
            <Link href="/register" className="btn-secondary text-xs">
              Sign up
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) {
    redirect(`/login/student?next=/report/${type}`);
  }

  return <ReportForm kind={type} />;
}
