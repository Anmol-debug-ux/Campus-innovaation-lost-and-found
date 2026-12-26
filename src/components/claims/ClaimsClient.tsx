'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui';
import type { ClaimRequest, ClaimSummaryForParticipant } from '@/types';

export function ClaimsClient({
  submitted,
  incomingRedacted,
}: {
  submitted: ClaimRequest[];
  incomingRedacted: ClaimSummaryForParticipant[];
}) {
  return (
    <div className="wrap space-y-8">
      <div className="bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">
            Claims &amp; handovers
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Private ownership proofs stay hidden from other users. Complete handover directly by scanning the owner&apos;s QR code.
          </p>
        </div>
        <Link href="/handover/scan" className="btn-accent text-xs">
          Scan Owner QR (Finder)
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Claims you submitted</h2>
        {submitted.length === 0 ? (
          <p className="tag text-sm text-navy/70">No submitted claims yet.</p>
        ) : (
          <div className="space-y-3">
            {submitted.map((c) => (
              <div key={c.id} className="tag flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Item ID: {c.itemId}</span>
                <div className="flex items-center gap-2">
                  <Badge text={c.workflowStatus ?? c.status} tone={c.workflowStatus === 'RETURNED' ? 'success' : 'found'} />
                  <Link href={`/claims/${c.id}`} className="text-xs font-semibold text-blue underline">
                    Open QR &amp; chat
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Claims on your found reports (redacted)</h2>
        {incomingRedacted.length === 0 ? (
          <p className="tag text-sm text-navy/70">No incoming claims yet.</p>
        ) : (
          <div className="space-y-3">
            {incomingRedacted.map((c) => (
              <div key={c.id} className="tag flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Item ID: {c.itemId}</span>
                <div className="flex items-center gap-2">
                  <Badge text={c.status} tone="neutral" />
                  <Link href={`/claims/${c.id}`} className="text-xs font-semibold text-blue underline">
                    Open chat / handover
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
