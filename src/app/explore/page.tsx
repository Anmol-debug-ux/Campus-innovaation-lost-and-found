import { Suspense } from 'react';
import { ExploreClient } from '@/components/items/ExploreClient';
import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import type { PublicItemReport } from '@/types';
import ExploreLoading from './loading';

export const revalidate = 15;

export default async function ExplorePage() {
  let items: PublicItemReport[] = [];
  let initialNextCursor: string | null = null;

  if (isAdminReady()) {
    try {
      const repo = createFirestoreItemRepository();
      const res = await repo.listPublic({ limit: 24, sort: 'newest' });
      items = res.items;
      initialNextCursor = res.nextCursor;
    } catch {
      items = [];
      initialNextCursor = null;
    }
  }

  return (
    <Suspense fallback={<ExploreLoading />}>
      <ExploreClient initialItems={items} initialNextCursor={initialNextCursor} />
    </Suspense>
  );
}
