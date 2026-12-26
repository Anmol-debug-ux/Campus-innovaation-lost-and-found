import { redirect } from 'next/navigation';
import { ClaimsClient } from '@/components/claims/ClaimsClient';
import { isAdminReady } from '@/lib/firebase/admin';
import {
  firestoreClaimRepository,
  listRedactedClaimsForFinder,
} from '@/lib/firebase/repositories';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function ClaimsPage() {
  if (!isAdminReady()) {
    return (
      <div className="wrap space-y-3">
        <h1 className="text-3xl font-extrabold">Claims & handovers</h1>
        <p className="tag text-sm text-navy/80">
          Connect the dedicated LostLink Firebase project to manage claims and handovers.
        </p>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) {
    redirect('/login/student?next=/claims');
  }

  const [submitted, incoming] = await Promise.all([
    firestoreClaimRepository.listByClaimant(session.uid),
    listRedactedClaimsForFinder(session.uid),
  ]);

  return <ClaimsClient submitted={submitted.items} incomingRedacted={incoming} />;
}
