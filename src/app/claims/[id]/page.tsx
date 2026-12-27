import { notFound, redirect } from 'next/navigation';
import { ClaimDetailClient } from '@/components/claims/ClaimDetailClient';
import { isAdminRole } from '@/config/constants';
import { isAdminReady } from '@/lib/firebase/admin';
import {
  firestoreClaimRepository,
  listClaimMessages,
} from '@/lib/firebase/repositories';
import { getOptionalSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

export default async function ClaimDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isAdminReady()) {
    return (
      <div className="wrap">
        <p className="tag text-sm">Firebase Admin SDK is not configured.</p>
      </div>
    );
  }

  const session = await getOptionalSession();
  if (!session) redirect('/login/student?next=/claims');

  const { id } = await params;
  const claim = await firestoreClaimRepository.getById(id);
  if (!claim) notFound();

  const isClaimant = claim.claimantUid === session.uid;
  const isFinder = claim.finderUid === session.uid;
  const isAdmin = isAdminRole(session.role);
  if (!isClaimant && !isFinder && !isAdmin) notFound();

  const messages = await listClaimMessages(id).catch(() => []);

  return (
    <ClaimDetailClient
      claimId={claim.id}
      itemId={claim.itemId}
      flowType={claim.flowType}
      offerNote={claim.offerNote ?? null}
      initialStatus={claim.status}
      initialWorkflowStatus={claim.workflowStatus}
      initialVerificationPassed={Boolean(claim.verificationPassed)}
      answers={isClaimant || isAdmin ? claim.answers : undefined}
      initialMessages={messages}
      isClaimant={isClaimant}
      isFinder={isFinder}
    />
  );
}
