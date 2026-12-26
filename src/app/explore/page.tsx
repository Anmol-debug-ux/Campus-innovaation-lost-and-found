import { ExploreClient } from '@/components/items/ExploreClient';
import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import type { PublicItemReport } from '@/types';

export const dynamic = 'force-dynamic';

export default async function ExplorePage() {
  let items: PublicItemReport[] = [];
  if (isAdminReady()) {
    try {
      const repo = createFirestoreItemRepository();
      const res = await repo.listPublic({ limit: 50, sort: 'newest' });
      items = res.items;
    } catch {
      items = [];
    }
  }
  return <ExploreClient initialItems={items} />;
}
