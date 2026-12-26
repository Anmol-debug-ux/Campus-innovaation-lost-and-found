'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ClaimRequest, ClaimSummaryForParticipant } from '@/types';
import { AbuseReportModal } from '@/components/claims/AbuseReportModal';
import { ClaimChat } from '@/components/claims/ClaimChat';
import { HandoverPanel } from '@/components/claims/HandoverPanel';
import { fetchClaimDetail, withdrawClaim, WorkflowApiError } from '@/lib/workflows/client';
import { canWithdrawClaimStatus, formatStatusLabel } from '@/lib/workflows/status';

interface ClaimDetailClientProps {
  claimId: string;
}

export function ClaimDetailClient({ claimId }: ClaimDetailClientProps) {
  const [role, setRole] = useState<'claimant' | 'finder' | 'admin' | null>(null);
  const [claim, setClaim] = useState<ClaimRequest | null>(null);
  const [summary, setSummary] = useState<ClaimSummaryForParticipant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAbuse, setShowAbuse] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchClaimDetail(claimId);
      setRole(data.role);
      if (data.role === 'finder') {
        setSummary(data.claimSummary);
        setClaim(null);
      } else {
        setClaim(data.claim);
        setSummary(null);
      }
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Unable to load claim details.');
    } finally {
      setLoading(false);
    }
  }, [claimId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleWithdraw() {
    try {
      await withdrawClaim(claimId);
      setNotice('Claim withdrawn.');
      await load();
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Could not withdraw claim.');
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-[#0B1730]/65">
        Loading claim…
      </div>
    );
  }

  const activeStatus = claim?.status ?? summary?.status;
  const activeItemId = claim?.itemId ?? summary?.itemId;

  if (error || !activeStatus || !activeItemId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-semibold">Unable to display claim</p>
          <p className="mt-1">{error ?? 'Claim not found.'}</p>
          <Link href="/claims" className="mt-3 inline-block font-semibold underline">
            Back to Claims
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link href="/claims" className="font-semibold text-[#2457D6] hover:underline">
          ← Back to Claims
        </Link>
        <button
          type="button"
          onClick={() => setShowAbuse(true)}
          className="font-semibold text-rose-700 hover:underline"
        >
          Report suspicious claim
        </button>
      </div>

      {notice && (
        <div role="status" className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      <section className="rounded-2xl border border-[#0B1730]/15 bg-[#F7F5EF] p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-[#0B1730]/60">{claimId}</p>
            <h1 className="mt-1 text-2xl font-bold text-[#0B1730]">
              Claim Status: {formatStatusLabel(activeStatus)}
            </h1>
            <p className="mt-1 text-xs text-[#0B1730]/75">
              Item:{' '}
              <Link
                href={`/item/${encodeURIComponent(activeItemId)}`}
                className="font-mono font-semibold text-[#2457D6] underline"
              >
                {activeItemId}
              </Link>
            </p>
          </div>

          {role === 'claimant' && canWithdrawClaimStatus(activeStatus) && (
            <button
              type="button"
              onClick={() => void handleWithdraw()}
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800"
            >
              Withdraw Claim
            </button>
          )}
        </div>

        {claim && (
          <div className="mt-5 space-y-3 rounded-xl border border-[#0B1730]/10 bg-white p-4 text-xs">
            <h2 className="font-bold text-[#0B1730]">Submitted Ownership Answers (Private)</h2>
            {claim.answers.map((ans, idx) => (
              <div key={`${ans.prompt}-${idx}`}>
                <p className="font-semibold text-[#0B1730]/70">{ans.prompt}</p>
                <p className="mt-0.5 text-[#0B1730]">{ans.answer}</p>
              </div>
            ))}
            {claim.reviewNote && (
              <div className="rounded-lg bg-[#F7F5EF] p-2.5 text-[#0B1730]">
                <span className="font-semibold">Moderator note:</span> {claim.reviewNote}
              </div>
            )}
          </div>
        )}
      </section>

      <HandoverPanel
        claimId={claimId}
        claimStatus={activeStatus}
        onItemReturned={() => void load()}
      />

      <ClaimChat claimId={claimId} claimStatus={activeStatus} />

      {showAbuse && (
        <AbuseReportModal
          targetType="claim"
          targetId={claimId}
          onClose={() => setShowAbuse(false)}
          onSubmitted={() => {
            setShowAbuse(false);
            setNotice('Abuse report submitted for moderator review.');
          }}
        />
      )}
    </div>
  );
}
