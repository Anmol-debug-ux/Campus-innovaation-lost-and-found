'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { ItemDetailResponse, MatchCandidate } from '@/types';
import { AbuseReportModal } from '@/components/claims/AbuseReportModal';
import { ClaimForm } from '@/components/claims/ClaimForm';
import {
  archiveItemReport,
  dismissItemMatch,
  fetchItemMatches,
  getItemDetail,
  WorkflowApiError,
} from '@/lib/workflows/client';
import { CUSTODY_LABELS } from '@/lib/workflows/constants';
import { canClaimItemStatus, formatStatusLabel } from '@/lib/workflows/status';

interface ItemDetailProps {
  itemId: string;
}

export function ItemDetail({ itemId }: ItemDetailProps) {
  const router = useRouter();
  const [detail, setDetail] = useState<ItemDetailResponse | null>(null);
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [showAbuseModal, setShowAbuseModal] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const loadItem = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getItemDetail(itemId);
      setDetail(data);
      if (data.isOwner || data.privateDetails) {
        try {
          const suggestions = await fetchItemMatches(itemId);
          setMatches(suggestions);
        } catch {
          // Matches endpoint is reporter/admin-only; non-fatal if unavailable.
        }
      }
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Unable to load this item.');
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    void loadItem();
  }, [loadItem]);

  async function handleDismissMatch(matchId: string) {
    try {
      await dismissItemMatch(matchId);
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
    } catch (err) {
      setActionMessage(err instanceof WorkflowApiError ? err.message : 'Could not dismiss match.');
    }
  }

  async function handleArchive() {
    if (!detail) return;
    setArchiving(true);
    setActionMessage(null);
    try {
      await archiveItemReport(detail.item.id);
      router.push('/explore');
    } catch (err) {
      setActionMessage(err instanceof WorkflowApiError ? err.message : 'Could not archive report.');
      setArchiving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-[#0B1730]/70">
        Loading report details…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-semibold">Unable to display report</p>
          <p className="mt-1">{error ?? 'Item report not found.'}</p>
          <Link href="/explore" className="mt-4 inline-block font-semibold underline">
            Back to Explorer
          </Link>
        </div>
      </div>
    );
  }

  const { item, privateDetails, isOwner } = detail;
  const canClaim = !isOwner && canClaimItemStatus(item.status);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link href="/explore" className="font-semibold text-[#2457D6] hover:underline">
          ← Back to Explore
        </Link>
        <button
          type="button"
          onClick={() => setShowAbuseModal(true)}
          className="font-semibold text-rose-700 hover:underline"
        >
          Report abuse / suspicious listing
        </button>
      </div>

      {actionMessage && (
        <div role="status" className="rounded-xl border border-[#35C3E8]/50 bg-[#35C3E8]/10 p-3 text-sm text-[#0B1730]">
          {actionMessage}
        </div>
      )}

      <article className="rounded-r-2xl rounded-l-[2.25rem] border border-[#0B1730]/15 bg-[#F7F5EF] p-6 pl-10 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-bold uppercase ${
                  item.kind === 'lost' ? 'bg-rose-100 text-rose-800' : 'bg-[#35C3E8]/25 text-[#0B1730]'
                }`}
              >
                {item.kind}
              </span>
              <span className="rounded-full border border-[#0B1730]/15 bg-white px-2.5 py-0.5 text-xs font-medium text-[#0B1730]">
                {item.category}
              </span>
              <span className="rounded-full bg-[#0B1730] px-2.5 py-0.5 text-xs font-medium text-[#F7F5EF]">
                {formatStatusLabel(item.status)}
              </span>
              {item.isHighValue && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  High-value verification
                </span>
              )}
            </div>
            <h1 className="text-3xl font-bold text-[#0B1730]">{item.name}</h1>
          </div>

          <div className="flex flex-wrap gap-2">
            {canClaim && (
              <button
                type="button"
                onClick={() => setShowClaimForm((v) => !v)}
                className="rounded-xl bg-[#2457D6] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e4ab8]"
              >
                {showClaimForm ? 'Close Claim Form' : 'Submit Ownership Claim'}
              </button>
            )}
            {isOwner && item.status !== 'returned' && item.status !== 'archived' && (
              <>
                <Link
                  href={`/report/${item.kind}?edit=${encodeURIComponent(item.id)}`}
                  className="rounded-xl border border-[#0B1730]/20 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1730] hover:border-[#2457D6]"
                >
                  Edit Report
                </Link>
                <button
                  type="button"
                  disabled={archiving}
                  onClick={() => void handleArchive()}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                >
                  {archiving ? 'Archiving…' : 'Archive'}
                </button>
              </>
            )}
          </div>
        </div>

        <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#0B1730]/85">
          {item.publicDescription}
        </p>

        {item.photoUrls.length > 0 && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {item.photoUrls.map((photo) => (
              <img
                key={photo.storagePath}
                src={photo.url}
                alt={photo.alt}
                className="h-44 w-full rounded-xl border border-[#0B1730]/10 object-cover"
              />
            ))}
          </div>
        )}

        <dl className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-[#0B1730]/10 bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="font-semibold text-[#0B1730]/60">Approximate zone</dt>
            <dd className="mt-0.5 font-medium text-[#0B1730]">{item.locationLabel}</dd>
          </div>
          <div>
            <dt className="font-semibold text-[#0B1730]/60">Date / window</dt>
            <dd className="mt-0.5 font-mono text-[#0B1730]">
              {item.eventDate} ({item.approxTimeSlot})
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-[#0B1730]/60">Privacy fuzz radius</dt>
            <dd className="mt-0.5 font-mono text-[#0B1730]">±{item.approxGeo.radiusMeters} m</dd>
          </div>
          <div>
            <dt className="font-semibold text-[#0B1730]/60">Public traits</dt>
            <dd className="mt-0.5 text-[#0B1730]">
              {[item.attributes.color, item.attributes.brand, item.attributes.material]
                .filter(Boolean)
                .join(' · ') || 'None specified'}
            </dd>
          </div>
        </dl>
      </article>

      {privateDetails && (
        <section
          aria-label="Private report details"
          className="rounded-2xl border border-[#2457D6]/30 bg-white p-5 shadow-sm"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0B1730]">
              Private Details (Visible only to you &amp; moderators)
            </h2>
            <span className="rounded-full bg-[#0B1730] px-2.5 py-0.5 text-[11px] font-semibold text-[#F7F5EF]">
              Restricted
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="sm:col-span-2">
              <dt className="font-semibold text-[#0B1730]/60">Hidden identifying details</dt>
              <dd className="mt-1 whitespace-pre-wrap text-[#0B1730]">
                {privateDetails.identifyingDetails}
              </dd>
            </div>
            {privateDetails.custodyType && (
              <div>
                <dt className="font-semibold text-[#0B1730]/60">Custody status</dt>
                <dd className="mt-1 text-[#0B1730]">
                  {CUSTODY_LABELS[privateDetails.custodyType]}
                  {privateDetails.custodyLocationNote ? ` — ${privateDetails.custodyLocationNote}` : ''}
                </dd>
              </div>
            )}
            <div>
              <dt className="font-semibold text-[#0B1730]/60">Exact time / Contact preference</dt>
              <dd className="mt-1 text-[#0B1730]">
                {privateDetails.eventTimeExact ?? 'Not specified'} · {privateDetails.contactPreference}
              </dd>
            </div>
            {privateDetails.duplicateOfItemId && (
              <div className="sm:col-span-2 rounded-lg bg-amber-50 p-2 text-amber-900">
                Potential duplicate flagged against item ID:{' '}
                <span className="font-mono">{privateDetails.duplicateOfItemId}</span>
              </div>
            )}
            {privateDetails.moderationNote && (
              <div className="sm:col-span-2 rounded-lg bg-[#F7F5EF] p-2 text-[#0B1730]">
                Moderator note: {privateDetails.moderationNote}
              </div>
            )}
          </dl>
        </section>
      )}

      {showClaimForm && canClaim && (
        <ClaimForm
          item={item}
          onSubmitted={(claim) => {
            setShowClaimForm(false);
            setActionMessage(`Claim ${claim.id} submitted (${formatStatusLabel(claim.status)}).`);
            router.push(`/claims/${encodeURIComponent(claim.id)}`);
          }}
        />
      )}

      {matches.length > 0 && (
        <section
          aria-label="Possible matches"
          className="rounded-2xl border border-[#0B1730]/15 bg-white p-5 shadow-sm"
        >
          <div className="mb-3">
            <h2 className="text-base font-semibold text-[#0B1730]">Suggested Matches (Review Only)</h2>
            <p className="text-xs text-[#0B1730]/65">
              Generated strictly from public fields. Matches never confirm ownership or reveal private marks.
            </p>
          </div>
          <ul className="space-y-3">
            {matches.map((match) => {
              const targetId = item.kind === 'lost' ? match.foundItemId : match.lostItemId;
              return (
                <li
                  key={match.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#0B1730]/10 bg-[#F7F5EF]/60 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#2457D6] px-2.5 py-0.5 text-xs font-bold text-white">
                        {match.score}% match
                      </span>
                      <span className="rounded-full bg-[#35C3E8]/25 px-2 py-0.5 text-[11px] font-semibold uppercase text-[#0B1730]">
                        {match.confidence} confidence
                      </span>
                    </div>
                    <ul className="list-inside list-disc text-xs text-[#0B1730]/80">
                      {match.explanations.map((exp, idx) => (
                        <li key={`${exp.signal}-${idx}`}>{exp.label}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex gap-2">
                    <Link
                      href={`/item/${encodeURIComponent(targetId)}`}
                      className="rounded-lg bg-[#0B1730] px-3 py-1.5 text-xs font-semibold text-[#F7F5EF]"
                    >
                      View Listing
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleDismissMatch(match.id)}
                      className="rounded-lg border border-[#0B1730]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1730]"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {showAbuseModal && (
        <AbuseReportModal
          targetType="item"
          targetId={item.id}
          onClose={() => setShowAbuseModal(false)}
          onSubmitted={() => {
            setShowAbuseModal(false);
            setActionMessage('Thank you. Your abuse report was submitted for moderator review.');
          }}
        />
      )}
    </div>
  );
}
