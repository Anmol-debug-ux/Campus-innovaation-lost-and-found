'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import type { ClaimMessage, HandoverRecord, OwnershipAnswer } from '@/types';

export function ClaimDetailClient({
  claimId,
  itemId,
  initialStatus,
  answers,
  initialMessages,
  initialHandover,
  isClaimant,
}: {
  claimId: string;
  itemId: string;
  initialStatus: string;
  answers?: OwnershipAnswer[];
  initialMessages: ClaimMessage[];
  initialHandover: HandoverRecord | null;
  isClaimant: boolean;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [messages, setMessages] = useState(initialMessages);
  const [handover, setHandover] = useState(initialHandover);
  const [body, setBody] = useState('');
  const [code, setCode] = useState('');
  const [msgNotice, setMsgNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    setMsgNotice(null);
    try {
      const res = await fetch(`/api/claims/${claimId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: ClaimMessage;
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to send message.');
        return;
      }
      setMessages((prev) => [...prev, json.data!]);
      setBody('');
      if (json.data.redacted) {
        setMsgNotice('Sensitive contact info was automatically redacted until handover approval.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function withdrawClaim() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/claims/${claimId}/withdraw`, { method: 'POST' });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setError(json.error?.message || 'Cannot withdraw claim.');
        return;
      }
      setStatus('withdrawn');
      setMsgNotice('Claim withdrawn.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmHandover(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/claims/${claimId}/handover/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verificationCode: code }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: HandoverRecord;
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Handover confirmation failed.');
        return;
      }
      setHandover(json.data);
      if (json.data.status === 'completed') setStatus('completed');
      setMsgNotice('Handover confirmation saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/claims" className="text-xs font-semibold text-blue underline">
            ← Back to Claims
          </Link>
          <h1 className="mt-1 text-3xl font-extrabold">Claim details</h1>
          <p className="text-sm text-navy/65">
            Item: <Link href={`/item/${itemId}`} className="underline">{itemId}</Link>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge text={status} tone="found" />
          {isClaimant && status !== 'completed' && status !== 'withdrawn' && (
            <button type="button" disabled={busy} onClick={withdrawClaim} className="btn-secondary py-1 text-xs">
              Withdraw claim
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {msgNotice && (
        <p role="status" className="rounded-md border border-cyan/40 bg-cyan/10 p-3 text-sm text-navy">
          {msgNotice}
        </p>
      )}

      {answers && answers.length > 0 && (
        <section className="space-y-2 rounded-xl border border-navy/15 bg-white p-5">
          <h2 className="font-display text-lg font-extrabold">Your private ownership answers</h2>
          {answers.map((a, i) => (
            <p key={i} className="text-sm text-navy/85">
              <strong>{a.prompt}</strong>: {a.answer}
            </p>
          ))}
        </section>
      )}

      {handover && (
        <section className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-extrabold text-emerald-950">
              Staffed Handover Scheduled
            </h2>
            <Badge text={handover.status} tone="success" />
          </div>
          <p className="text-sm text-emerald-950">
            Meeting spot: <strong>{handover.meetingSpotLabel}</strong>
          </p>
          <p className="text-xs text-emerald-900">
            Window: {handover.scheduledWindowStart} → {handover.scheduledWindowEnd}
          </p>
          <p className="text-xs text-emerald-900">
            Claimant confirmed: {handover.claimantConfirmedAt ? 'Yes' : 'Pending'} · Custodian confirmed:{' '}
            {handover.custodianConfirmedAt ? 'Yes' : 'Pending'}
          </p>
          {handover.directionsUrl && (
            <a
              href={handover.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-xs font-semibold text-blue underline"
            >
              Open directions link
            </a>
          )}
          {handover.status !== 'completed' && (
            <form onSubmit={confirmHandover} className="flex flex-wrap items-center gap-2 pt-2">
              <input
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                placeholder="6-digit code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="field max-w-[180px]"
              />
              <button type="submit" disabled={busy} className="btn text-xs">
                Confirm handover
              </button>
            </form>
          )}
        </section>
      )}

      {/* Moderated claim chat */}
      <section className="space-y-3 rounded-xl border border-navy/15 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-extrabold">Moderated claim chat</h2>
          <p className="text-xs text-navy/65">
            Phone numbers and emails are redacted automatically before admin approval.
          </p>
        </div>

        <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg bg-paper p-3">
          {messages.length === 0 ? (
            <p className="text-xs text-navy/60">No messages yet.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="rounded-lg border border-navy/10 bg-white p-2.5 text-sm">
                <div className="flex items-center justify-between text-[11px] text-navy/55">
                  <span className="font-semibold uppercase">{m.senderRoleLabel}</span>
                  <span>{m.createdAt}</span>
                </div>
                <p className="mt-1 text-navy">{m.body}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={sendMessage} className="flex gap-2">
          <input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a message…"
            className="field"
            maxLength={1000}
          />
          <button type="submit" disabled={busy} className="btn shrink-0 text-sm">
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
