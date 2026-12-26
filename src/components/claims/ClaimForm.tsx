'use client';

import { useState, type FormEvent } from 'react';
import type { ClaimRequest, OwnershipAnswer, PublicItemReport } from '@/types';
import { PhotoUploader, type SelectedUploadFile } from '@/components/reports/PhotoUploader';
import { submitClaim, WorkflowApiError } from '@/lib/workflows/client';
import { DEFAULT_OWNERSHIP_PROMPTS, MAX_CLAIM_EVIDENCE } from '@/lib/workflows/constants';

interface ClaimFormProps {
  item: PublicItemReport;
  prompts?: readonly string[];
  onSubmitted: (claim: ClaimRequest) => void;
}

export function ClaimForm({ item, prompts = DEFAULT_OWNERSHIP_PROMPTS, onSubmitted }: ClaimFormProps) {
  const [answers, setAnswers] = useState<string[]>(() => prompts.map(() => ''));
  const [evidenceFiles, setEvidenceFiles] = useState<SelectedUploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const formatted: OwnershipAnswer[] = prompts
      .map((prompt, idx) => ({
        prompt,
        answer: (answers[idx] ?? '').trim(),
      }))
      .filter((entry) => entry.answer.length > 0);

    if (formatted.length === 0) {
      setError('Please answer at least one ownership verification question.');
      return;
    }

    setSubmitting(true);
    try {
      const claim = await submitClaim({
        itemId: item.id,
        answers: formatted,
      });
      onSubmitted(claim);
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Unable to submit claim.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-[#2457D6]/30 bg-white p-6 shadow-sm"
    >
      <div>
        <h2 className="text-lg font-bold text-[#0B1730]">Verify Ownership for “{item.name}”</h2>
        <p className="mt-1 text-xs text-[#0B1730]/70">
          Your answers are stored privately for Admin verification only and are never shared with the finder or publicly.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {prompts.map((prompt, idx) => (
          <div key={prompt}>
            <label
              htmlFor={`claim-answer-${idx}`}
              className="block text-xs font-semibold text-[#0B1730]"
            >
              {idx + 1}. {prompt}
            </label>
            <textarea
              id={`claim-answer-${idx}`}
              required={idx === 0}
              minLength={2}
              maxLength={500}
              rows={2}
              value={answers[idx] ?? ''}
              onChange={(e) => {
                const next = [...answers];
                next[idx] = e.target.value;
                setAnswers(next);
              }}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>
        ))}
      </div>

      <PhotoUploader
        purpose="claim_evidence"
        maxFiles={MAX_CLAIM_EVIDENCE}
        files={evidenceFiles}
        onChange={setEvidenceFiles}
      />

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-[#2457D6] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e4ab8] disabled:opacity-60"
        >
          {submitting ? 'Submitting Claim…' : 'Submit Claim for Review'}
        </button>
      </div>
    </form>
  );
}
