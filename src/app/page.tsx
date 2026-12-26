import Link from 'next/link';
import { CampusMap } from '@/components/map/CampusMap';
import { Badge } from '@/components/ui';
import { isAdminReady } from '@/lib/firebase/admin';
import { createFirestoreItemRepository } from '@/lib/firebase/repositories';
import { ITEM_CATEGORIES, type PublicItemReport } from '@/types';

export const dynamic = 'force-dynamic';

async function loadRecentListings(): Promise<PublicItemReport[]> {
  if (!isAdminReady()) return [];
  try {
    const repo = createFirestoreItemRepository();
    const res = await repo.listPublic({ limit: 6, sort: 'newest' });
    return res.items;
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const recent = await loadRecentListings();

  return (
    <>
      <section className="bg-navy text-white">
        <div className="wrap py-20">
          <p className="mb-3 inline-block rounded-full border border-cyan/40 bg-cyan/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-cyan">
            MMMUT Gorakhpur
          </p>
          <h1 className="max-w-2xl text-4xl font-extrabold leading-tight sm:text-5xl">
            Find what matters. Return what belongs.
          </h1>
          <p className="my-6 max-w-xl text-white/75">
            The verified lost and found desk for Madan Mohan Malaviya University of
            Technology. Report an item, inspect rule-based suggested matches, and
            complete safe staffed handovers.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/report/lost" className="btn">
              I lost something
            </Link>
            <Link
              href="/report/found"
              className="btn bg-cyan !text-navy hover:bg-white"
            >
              I found something
            </Link>
            <Link
              href="/explore"
              className="inline-flex items-center rounded-md border border-white/25 px-4 py-2 font-semibold text-white transition hover:border-cyan hover:text-cyan"
            >
              Explore listings
            </Link>
          </div>
        </div>
      </section>

      <div className="wrap space-y-12">
        <section>
          <h2 className="mb-4 text-2xl font-extrabold">How it works</h2>
          <ol className="grid gap-3 sm:grid-cols-3">
            {[
              {
                step: '1',
                title: 'Post securely',
                body: 'Public titles stay searchable while serial numbers, marks, and exact residence spots stay strictly private.',
              },
              {
                step: '2',
                title: 'Verify ownership',
                body: 'Rule-based matching surfaces candidates with reasons. Claimants answer private questions reviewed by an admin.',
              },
              {
                step: '3',
                title: 'Meet at a staffed desk',
                body: 'After approval, directions to a staffed campus handover point unlock with dual confirmation.',
              },
            ].map((item) => (
              <li key={item.step} className="tag">
                <span className="text-xs font-bold uppercase tracking-wider text-blue">
                  Step {item.step}
                </span>
                <h3 className="mt-1 text-lg font-bold">{item.title}</h3>
                <p className="mt-1 text-sm text-navy/75">{item.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-2xl font-extrabold">Recent approved listings</h2>
            <Link href="/explore" className="text-sm font-semibold text-blue hover:underline">
              View all
            </Link>
          </div>
          {recent.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {recent.map((item) => (
                <Link key={item.id} href={`/item/${item.id}`} className="tag hover:border-blue">
                  <Badge text={item.kind} />
                  <h3 className="mt-2 text-lg font-semibold">{item.name}</h3>
                  <p className="text-sm text-navy/70">
                    {item.locationLabel} · {item.eventDate}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="tag text-sm text-navy/75">
              No live approved listings yet. Connect the dedicated LostLink Firebase project
              and approve the first report to populate this feed.
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-xl font-extrabold">Categories</h2>
          <div className="flex flex-wrap gap-2">
            {ITEM_CATEGORIES.map((category) => (
              <span
                key={category}
                className="rounded-full border border-navy/15 bg-white px-3 py-1 text-xs font-semibold text-navy/85"
              >
                {category}
              </span>
            ))}
          </div>
        </section>

        <CampusMap items={recent} />

        <section>
          <h2 className="mb-2 text-2xl font-extrabold">Safety & FAQ</h2>
          <div className="divide-y divide-navy/15 rounded-xl border border-navy/15 bg-white px-5">
            {[
              [
                'Who can see identifying details?',
                'Only the report owner and authorized campus reviewers. They are stored in a separate private collection and never appear on public listings.',
              ],
              [
                'How do students log in?',
                'Students sign in with their normalized MMMUT roll number and password, backed by server-verified Firebase authentication and mobile OTP verification.',
              ],
              [
                'Where should I hand over an item?',
                'At an approved staffed campus desk (Main Gate Security Desk, Central Library, CSE Department, or Admin Block) after admin approval.',
              ],
            ].map(([q, a]) => (
              <details key={q} className="py-4">
                <summary className="cursor-pointer font-semibold text-navy">{q}</summary>
                <p className="mt-2 text-sm text-navy/75">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
