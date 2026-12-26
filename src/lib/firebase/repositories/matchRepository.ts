import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import type { MatchCandidate, MatchRepository } from '@/types';

export const firestoreMatchRepository: MatchRepository = {
  async listForItem(itemId: string, kind: 'lost' | 'found'): Promise<MatchCandidate[]> {
    const field = kind === 'lost' ? 'lostItemId' : 'foundItemId';
    const snap = await getAdminDb()
      .collection('matches')
      .where(field, '==', itemId)
      .orderBy('score', 'desc')
      .limit(15)
      .get();

    return snap.docs
      .map((d) => d.data() as MatchCandidate)
      .filter((m) => m.status !== 'dismissed');
  },

  async dismiss(matchId: string): Promise<void> {
    await getAdminDb().collection('matches').doc(matchId).update({
      status: 'dismissed',
    });
  },
};
