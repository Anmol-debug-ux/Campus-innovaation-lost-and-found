'use client';

import Link from 'next/link';
import type { DuplicateCandidate } from '@/types';

interface DuplicateModalProps {
  candidates: readonly DuplicateCandidate[];
  onCancel: () => void;
  onProceedAnyway: () => void;
}

export function DuplicateModal({ candidates, onCancel, onProceedAnyway }: DuplicateModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1730]/60 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#0B1730]/20 bg-[#F7F5EF] p-6 shadow-xl">
        <h2 id="duplicate-modal-title" className="text-lg font-bold text-[#0B1730]">
          Possible Duplicate Reports Found
        </h2>
        <p className="mt-1 text-xs leading-5 text-[#0B1730]/75">
          We found similar existing listings. Please review them before submitting to avoid duplicate reports.
        </p>

        <ul className="mt-4 max-h-64 space-y-2 overflow-y-auto">
          {candidates.map((dup) => (
            <li
              key={dup.itemId}
              className="flex items-start justify-between gap-3 rounded-xl border border-[#0B1730]/15 bg-white p-3"
            >
              <div className="min-w-0 text-xs">
                <p className="truncate font-semibold text-[#0B1730]">{dup.name}</p>
                <p className="text-[#0B1730]/70">
                  {dup.category} · {dup.locationLabel} · {dup.eventDate}
                </p>
                <p className="mt-1 text-[11px] text-[#2457D6]">{dup.reason}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  {dup.similarity}%
                </span>
                <Link
                  href={`/item/${encodeURIComponent(dup.itemId)}`}
                  target="_blank"
                  className="text-[11px] font-semibold text-[#2457D6] hover:underline"
                >
                  Open ↗
                </Link>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#0B1730]/20 bg-white px-4 py-2 text-xs font-semibold text-[#0B1730]"
          >
            Go Back &amp; Edit
          </button>
          <button
            type="button"
            onClick={onProceedAnyway}
            className="rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-[#F7F5EF]"
          >
            Submit as New Report
          </button>
        </div>
      </div>
    </div>
  );
}
