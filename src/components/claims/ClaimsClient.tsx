'use client';

import { useState } from 'react';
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
  const [handoverCode, setHandoverCode] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function confirmHandover(claimId: string) {
    setError(null);
    setMessage(null);
    const code = handoverCode[claimId] ?? '';
    const res = await fetch(`/api/claims/${claimId}/handover/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verificationCode: code }),
    });
    const body = (await res.json()) as { ok: boolean; error?: { message?: string } };
    if (!res.ok || !body.ok) {
      setError(body.error?.message || 'Handover confirmation failed.');
      return;
    }
    setMessage('Handover confirmation recorded.');
  }

  return (
    <div className="wrap space-y-8">
      <div className="bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">
            Claims &amp; handovers
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Private ownership proofs stay hidden from other users. Use QR handover when meeting in person.
          </p>
        </div>
        <Link href="/handover/scan" className="btn-accent text-xs">
          Scan Owner QR (Finder)
        </Link>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Claims you submitted</h2>
        {submitted.length === 0 ? (
          <p className="tag text-sm text-navy/70">No submitted claims yet.</p>
        ) : (
          <div className="space-y-3">
            {submitted.map((c) => (
              <div key={c.id} className="tag space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">Item ID: {c.itemId}</span>
                  <div className="flex items-center gap-2">
                    <Badge text={c.status} tone="found" />
                    <Link href={`/claims/${c.id}`} className="text-xs font-semibold text-blue underline">
                      Open chat & details
                    </Link>
                  </div>
                </div>
                {c.status === 'handover_pending' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit handover code"
                      className="field max-w-[200px]"
                      value={handoverCode[c.id] ?? ''}
                      onChange={(e) =>
                        setHandoverCode((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                    />
                    <button type="button" className="btn text-sm" onClick={() => confirmHandover(c.id)}>
                      Confirm handover
                    </button>
                  </div>
                )}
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
