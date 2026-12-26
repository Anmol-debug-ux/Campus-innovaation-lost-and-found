'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ClaimRequest, ClaimSummaryForParticipant } from '@/types';
import { listMyClaims, withdrawClaim, WorkflowApiError } from '@/lib/workflows/client';
import { canWithdrawClaimStatus, formatStatusLabel } from '@/lib/workflows/status';

export function ClaimsDashboardClient() {
  const [submitted, setSubmitted] = useState<ClaimRequest[]>([]);
  const [received, setReceived] = useState<ClaimSummaryForParticipant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listMyClaims();
      setSubmitted(data.submittedClaims);
      setReceived(data.receivedClaims);
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Unable to load claims.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  async function handleWithdraw(claimId: string) {
    try {
      await withdrawClaim(claimId);
      await loadClaims();
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Could not withdraw claim.');
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2457D6]">
            MMMUT Gorakhpur · Recovery Tracker
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#0B1730]">Claims &amp; Handovers</h1>
          <p className="mt-1 text-sm text-[#0B1730]/70">
            Track submitted claims, Admin verification status, and scheduled campus handovers.
          </p>
        </div>
        <Link
          href="/explore"
          className="rounded-xl border border-[#0B1730]/20 bg-white px-4 py-2 text-sm font-semibold text-[#0B1730]"
        >
          Browse Items
        </Link>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#0B1730]/60">Loading claims…</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-[#0B1730]/15 bg-[#F7F5EF] p-5">
            <h2 className="text-lg font-bold text-[#0B1730]">My Submitted Claims</h2>
            {submitted.length === 0 ? (
              <p className="text-xs text-[#0B1730]/65">You have not submitted any claims yet.</p>
            ) : (
              <ul className="space-y-3">
                {submitted.map((claim) => (
                  <li key={claim.id} className="rounded-xl border border-[#0B1730]/10 bg-white p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0B1730]">{claim.id}</span>
                      <span className="rounded-full bg-[#35C3E8]/25 px-2.5 py-0.5 font-semibold text-[#0B1730]">
                        {formatStatusLabel(claim.status)}
                      </span>
                    </div>
                    <p className="mt-1 text-[#0B1730]/70">
                      Item: <span className="font-mono">{claim.itemId}</span>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href={`/claims/${encodeURIComponent(claim.id)}`}
                        className="rounded-lg bg-[#0B1730] px-3 py-1.5 font-semibold text-[#F7F5EF]"
                      >
                        Open Claim
                      </Link>
                      {canWithdrawClaimStatus(claim.status) && (
                        <button
                          type="button"
                          onClick={() => void handleWithdraw(claim.id)}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800"
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-[#0B1730]/15 bg-[#F7F5EF] p-5">
            <div>
              <h2 className="text-lg font-bold text-[#0B1730]">Claims on My Found Reports</h2>
              <p className="text-[11px] text-[#0B1730]/65">
                Claimant proof and private answers stay hidden from finders until Admin review.
              </p>
            </div>
            {received.length === 0 ? (
              <p className="text-xs text-[#0B1730]/65">No claims received on your found reports yet.</p>
            ) : (
              <ul className="space-y-3">
                {received.map((summary) => (
                  <li key={summary.id} className="rounded-xl border border-[#0B1730]/10 bg-white p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0B1730]">{summary.id}</span>
                      <span className="rounded-full bg-[#2457D6]/15 px-2.5 py-0.5 font-semibold text-[#2457D6]">
                        {formatStatusLabel(summary.status)}
                      </span>
                    </div>
                    <p className="mt-1 text-[#0B1730]/70">
                      Item: <span className="font-mono">{summary.itemId}</span>
                    </p>
                    <Link
                      href={`/claims/${encodeURIComponent(summary.id)}`}
                      className="mt-3 inline-block rounded-lg bg-[#2457D6] px-3 py-1.5 font-semibold text-white"
                    >
                      View Status &amp; Handover
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
