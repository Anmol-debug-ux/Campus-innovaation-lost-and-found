import { notFound } from 'next/navigation';
import { ItemDetailClient } from '@/components/items/ItemDetailClient';
import { isAdminRole } from '@/config/constants';
import { isAdminReady } from '@/lib/firebase/admin';
import {
  createFirestoreItemRepository,
  firestoreMatchRepository,
} from '@/lib/firebase/repositories';
import { getOptionalSession } from '@/server/auth/session';
import { PUBLIC_VISIBLE_STATUSES, type MatchCandidate } from '@/types';

export const dynamic = 'force-dynamic';

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isAdminReady()) {
    return (
      <div className="wrap">
        <p className="tag text-sm">
          Connect the dedicated LostLink Firebase project to view live item details.
        </p>
      </div>
    );
  }

  const { id } = await params;
  const repo = createFirestoreItemRepository();
  const [item, priv, session] = await Promise.all([
    repo.getPublicById(id),
    repo.getPrivateById(id),
    getOptionalSession().catch(() => null),
  ]);

  if (!item) notFound();

  const isOwner = Boolean(session && priv && priv.reporterUid === session.uid);
  const isAdmin = Boolean(session && isAdminRole(session.role));

  if (!PUBLIC_VISIBLE_STATUSES.includes(item.status) && !isOwner && !isAdmin) {
    notFound();
  }

  let matches: MatchCandidate[] = [];
  if (isOwner || isAdmin) {
    matches = await firestoreMatchRepository.listForItem(id, item.kind).catch(() => []);
  }

  return (
    <ItemDetailClient
      item={item}
      privateDetails={isOwner || isAdmin ? priv ?? undefined : undefined}
      matches={matches}
      isOwner={isOwner}
      isAuthenticated={Boolean(session)}
    />
  );
}
