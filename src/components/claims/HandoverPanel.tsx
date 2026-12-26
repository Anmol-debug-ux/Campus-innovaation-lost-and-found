'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ClaimStatus, HandoverRecord } from '@/types';
import { confirmHandover, fetchHandover, WorkflowApiError } from '@/lib/workflows/client';
import { formatStatusLabel, HANDOVER_VISIBLE_CLAIM_STATUSES } from '@/lib/workflows/status';

interface HandoverPanelProps {
  claimId: string;
  claimStatus: ClaimStatus;
  onItemReturned?: () => void;
}

export function HandoverPanel({ claimId, claimStatus, onItemReturned }: HandoverPanelProps) {
  const [handover, setHandover] = useState<HandoverRecord | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const eligible = HANDOVER_VISIBLE_CLAIM_STATUSES.has(claimStatus);

  const loadHandover = useCallback(async () => {
    if (!eligible) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHandover(claimId);
      setHandover(data);
    } catch (err) {
      if (err instanceof WorkflowApiError && err.status === 404) {
        setHandover(null);
      } else {
        setError(err instanceof WorkflowApiError ? err.message : 'Could not load handover details.');
      }
    } finally {
      setLoading(false);
    }
  }, [claimId, eligible]);

  useEffect(() => {
    void loadHandover();
  }, [loadHandover]);

  async function handleConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const res = await confirmHandover(claimId, {
        verificationCode: verificationCode.trim().toUpperCase(),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setHandover(res.handover);
      setVerificationCode('');
      setNote('');
      if (res.itemReturned) {
        setMessage('Both sides confirmed handover. The item is now marked Returned.');
        onItemReturned?.();
      } else {
        setMessage('Your confirmation was recorded. Waiting for the other party to confirm.');
      }
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Handover confirmation failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!eligible) {
    return (
      <section className="rounded-2xl border border-[#0B1730]/15 bg-[#F7F5EF] p-5 text-xs text-[#0B1730]/75">
        <h2 className="text-sm font-semibold text-[#0B1730]">Secure Handover</h2>
        <p className="mt-1">
          Meeting location, directions, and handover verification are unlocked only after an Admin approves this claim.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Secure handover verification"
      className="space-y-4 rounded-2xl border border-[#2457D6]/30 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[#0B1730]">Secure Campus Handover</h2>
        {handover && (
          <span className="rounded-full bg-[#35C3E8]/25 px-2.5 py-0.5 text-xs font-semibold text-[#0B1730]">
            {formatStatusLabel(handover.status)}
          </span>
        )}
      </div>

      {loading && <p className="text-xs text-[#0B1730]/60">Loading handover details…</p>}
      {error && (
        <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          {message}
        </div>
      )}

      {!loading && !handover && !error && (
        <p className="text-xs text-[#0B1730]/70">
          Claim approved. An Admin will schedule a staffed campus handover desk and time window shortly.
        </p>
      )}

      {handover && (
        <>
          <dl className="grid grid-cols-1 gap-3 rounded-xl bg-[#F7F5EF] p-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-[#0B1730]/60">Meeting desk</dt>
              <dd className="mt-0.5 font-semibold text-[#0B1730]">{handover.meetingSpotLabel}</dd>
            </div>
            <div>
              <dt className="font-semibold text-[#0B1730]/60">Window</dt>
              <dd className="mt-0.5 font-mono text-[#0B1730]">
                {handover.scheduledWindowStart.slice(0, 16).replace('T', ' ')} →{' '}
                {handover.scheduledWindowEnd.slice(11, 16)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-[#0B1730]/60">Claimant confirmation</dt>
              <dd className="mt-0.5 text-[#0B1730]">
                {handover.claimantConfirmedAt ? 'Confirmed' : 'Pending'}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-[#0B1730]/60">Custodian confirmation</dt>
              <dd className="mt-0.5 text-[#0B1730]">
                {handover.custodianConfirmedAt ? 'Confirmed' : 'Pending'}
              </dd>
            </div>
          </dl>

          <a
            href={handover.directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg border border-[#2457D6]/40 bg-[#2457D6]/5 px-3 py-1.5 text-xs font-semibold text-[#2457D6] hover:bg-[#2457D6]/10"
          >
            Open Google Maps Directions ↗
          </a>

          {handover.status !== 'completed' && handover.status !== 'cancelled' && (
            <form onSubmit={(e) => void handleConfirm(e)} className="space-y-3 border-t border-[#0B1730]/10 pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="handover-code" className="block text-xs font-semibold text-[#0B1730]">
                    Verification code *
                  </label>
                  <input
                    id="handover-code"
                    type="text"
                    required
                    minLength={4}
                    maxLength={16}
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.toUpperCase())}
                    placeholder="e.g., 7K4P9M"
                    className="mt-1 w-full rounded-lg border border-[#0B1730]/20 px-3 py-2 font-mono text-sm uppercase tracking-wider text-[#0B1730]"
                  />
                </div>
                <div>
                  <label htmlFor="handover-note" className="block text-xs font-semibold text-[#0B1730]">
                    Optional note
                  </label>
                  <input
                    id="handover-note"
                    type="text"
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#0B1730]/20 px-3 py-2 text-sm text-[#0B1730]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-[#0B1730] px-5 py-2 text-xs font-semibold text-[#F7F5EF] disabled:opacity-60"
              >
                {submitting ? 'Verifying…' : 'Confirm Handover'}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
