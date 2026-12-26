'use client';

import { useState, type FormEvent } from 'react';
import type { AbuseReason, AbuseTargetType } from '@/types';
import { submitAbuseReport, WorkflowApiError } from '@/lib/workflows/client';
import { ABUSE_REASON_LABELS, ABUSE_REASONS } from '@/lib/workflows/constants';

interface AbuseReportModalProps {
  targetType: AbuseTargetType;
  targetId: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function AbuseReportModal({ targetType, targetId, onClose, onSubmitted }: AbuseReportModalProps) {
  const [reason, setReason] = useState<AbuseReason>('fake_listing');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await submitAbuseReport({
        targetType,
        targetId,
        reason,
        details: details.trim(),
      });
      onSubmitted();
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="abuse-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1730]/60 p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md space-y-4 rounded-2xl border border-[#0B1730]/20 bg-[#F7F5EF] p-6 shadow-xl"
      >
        <div>
          <h2 id="abuse-modal-title" className="text-lg font-bold text-[#0B1730]">
            Report Suspicious Content
          </h2>
          <p className="mt-1 text-xs text-[#0B1730]/70">
            Target: <span className="font-mono">{targetType}</span> ({targetId})
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </p>
        )}

        <div>
          <label htmlFor="abuse-reason" className="block text-xs font-semibold text-[#0B1730]">
            Reason *
          </label>
          <select
            id="abuse-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value as AbuseReason)}
            className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
          >
            {ABUSE_REASONS.map((r) => (
              <option key={r} value={r}>
                {ABUSE_REASON_LABELS[r]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="abuse-details" className="block text-xs font-semibold text-[#0B1730]">
            Details * (minimum 10 characters)
          </label>
          <textarea
            id="abuse-details"
            required
            minLength={10}
            maxLength={1000}
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#0B1730]/20 bg-white px-4 py-2 text-xs font-semibold text-[#0B1730]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
}
