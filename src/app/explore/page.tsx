import { ExploreClient } from '@/components/items/ExploreClient';
import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import type { PublicItemReport } from '@/types';

export const dynamic = 'force-dynamic';

export default async function ExplorePage() {
  let items: PublicItemReport[] = [];
  let initialNextCursor: string | null = null;

  if (isAdminReady()) {
    try {
      const repo = createFirestoreItemRepository();
      const res = await repo.listPublic({ limit: 20, sort: 'newest' });
      items = res.items;
      initialNextCursor = res.nextCursor;
    } catch {
      items = [];
      initialNextCursor = null;
    }
  }

  return <ExploreClient initialItems={items} initialNextCursor={initialNextCursor} />;
}
