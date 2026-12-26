import { redirect } from 'next/navigation';
import { QrScannerClient } from '@/components/handover/QrScannerClient';
import { isAdminReady } from '@/lib/firebase/admin';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function HandoverScanPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap">
        <p className="bento text-sm text-slate-600">
          Connect the dedicated LostLink Firebase project to use QR handover scanning.
        </p>
      </div>
    );
  }
  const session = await getOptionalSession();
  if (!session) redirect('/login/student?next=/handover/scan');

  return <QrScannerClient />;
}
