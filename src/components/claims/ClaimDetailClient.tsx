'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { QrCode, RefreshCw, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { ClaimFlowType, ClaimMessage, ClaimWorkflowStatus, OwnershipAnswer } from '@/types';

const QR_ELIGIBLE = new Set(['VERIFICATION_PASSED', 'APPROVED', 'READY_FOR_HANDOVER']);

export function ClaimDetailClient({
  claimId,
  itemId,
  flowType,
  offerNote,
  initialStatus,
  initialWorkflowStatus,
  initialVerificationPassed = false,
  answers,
  initialMessages,
  isClaimant,
  isFinder = false,
}: {
  claimId: string;
  itemId: string;
  flowType?: ClaimFlowType;
  offerNote?: string | null;
  initialStatus: string;
  initialWorkflowStatus?: ClaimWorkflowStatus;
  initialVerificationPassed?: boolean;
  answers?: OwnershipAnswer[];
  initialMessages: ClaimMessage[];
  isClaimant: boolean;
  isFinder?: boolean;
}) {
  const isLostOffer = flowType === 'lost_item_offer';
  const [status, setStatus] = useState(initialStatus);
  const [workflowStatus, setWorkflowStatus] = useState<string>(
    initialWorkflowStatus ?? initialStatus
  );
  const [messages, setMessages] = useState(initialMessages);
  const [body, setBody] = useState('');
  const [verifyAnswer, setVerifyAnswer] = useState('');
  const [qaQuestion, setQaQuestion] = useState<string | null>(null);
  const [attemptsLeft, setAttemptsLeft] = useState<number>(3);
  const [isLocked, setIsLocked] = useState(false);

  // Single-use QR state (10-min TTL with live countdown)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [qrExpiresAtMs, setQrExpiresAtMs] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  const [msgNotice, setMsgNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isClaimant || workflowStatus !== 'PENDING_VERIFICATION') return;
    fetch(`/api/items/${itemId}/verification-question?claimId=${encodeURIComponent(claimId)}`)
      .then((r) => r.json())
      .then((j: { ok: boolean; data?: { question?: string | null; attemptsRemaining?: number; isLocked?: boolean } }) => {
        if (j.ok && j.data) {
          setQaQuestion(j.data.question ?? null);
          if (typeof j.data.attemptsRemaining === 'number') setAttemptsLeft(j.data.attemptsRemaining);
          setIsLocked(Boolean(j.data.isLocked));
        }
      })
      .catch(() => undefined);
  }, [claimId, isClaimant, itemId, workflowStatus]);

  useEffect(() => {
    if (!qrExpiresAtMs) return;
    const tick = () => {
      const diff = Math.max(0, Math.floor((qrExpiresAtMs - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [qrExpiresAtMs]);

  const canGenerateQr =
    isClaimant &&
    workflowStatus !== 'RETURNED' &&
    workflowStatus !== 'CANCELLED' &&
    workflowStatus !== 'REJECTED' &&
    workflowStatus !== 'PENDING_VERIFICATION' &&
    workflowStatus !== 'VERIFICATION_FAILED' &&
    (initialVerificationPassed ||
      QR_ELIGIBLE.has(workflowStatus) ||
      workflowStatus === 'PENDING_ADMIN_REVIEW' ||
      status === 'handover_pending' ||
      (!initialWorkflowStatus && status === 'approved'));

  async function submitVerificationAnswer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsgNotice(null);
    try {
      const res = await fetch(`/api/claims/${claimId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: verifyAnswer }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          passed: boolean;
          workflowStatus: ClaimWorkflowStatus;
          attemptsRemaining: number;
          isLocked: boolean;
          message: string;
        };
        error?: { message?: string };
      };
      if (json.data) {
        setAttemptsLeft(json.data.attemptsRemaining);
        setIsLocked(json.data.isLocked);
        setWorkflowStatus(json.data.workflowStatus);
        if (json.data.passed) {
          setMsgNotice(json.data.message);
          setVerifyAnswer('');
          return;
        }
        setError(json.data.message);
        setVerifyAnswer('');
        return;
      }
      setError(json.error?.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function generateQr() {
    setBusy(true);
    setError(null);
    setMsgNotice(null);
    try {
      const res = await fetch(`/api/claims/${claimId}/qr`, { method: 'POST' });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { qrPayload: string; qrDataUrl: string; expiresAtMs: number };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Could not generate handover QR.');
        return;
      }
      setQrPayload(json.data.qrPayload);
      setQrDataUrl(json.data.qrDataUrl);
      setQrExpiresAtMs(json.data.expiresAtMs);
      setWorkflowStatus('READY_FOR_HANDOVER');
      setMsgNotice('Secure single-use QR generated. Show it to the Finder within 10 minutes.');
    } finally {
      setBusy(false);
    }
  }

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
        setMsgNotice('Sensitive contact info was automatically redacted for safety.');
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
      setWorkflowStatus('CANCELLED');
      setQrDataUrl(null);
      setQrExpiresAtMs(null);
      setMsgNotice('Claim cancelled and any active handover QR revoked.');
    } finally {
      setBusy(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const qrExpired = Boolean(qrExpiresAtMs && secondsLeft === 0);

  return (
    <div className="wrap max-w-3xl space-y-6">
      <div className="bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/claims" className="text-xs font-semibold text-amber-600 underline">
            ← Back to Claims
          </Link>
          <h1 className="mt-1 font-display text-3xl font-light text-navy">
            {isLostOffer ? 'Found-item offer' : 'Claim details'}
          </h1>
          <p className="text-xs text-slate-500">
            Item: <Link href={`/item/${itemId}`} className="font-mono underline">{itemId}</Link>
            {isLostOffer ? ' · Finder contacted you about your lost report' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            text={workflowStatus}
            tone={
              workflowStatus === 'RETURNED' || workflowStatus === 'READY_FOR_HANDOVER'
                ? 'success'
                : workflowStatus === 'CANCELLED' || workflowStatus === 'VERIFICATION_FAILED'
                  ? 'danger'
                  : 'warning'
            }
          />
          {isFinder && workflowStatus !== 'RETURNED' && (
            <Link href="/handover/scan" className="btn-accent py-1.5 text-xs">
              <QrCode size={13} /> Scan Owner QR
            </Link>
          )}
          {isClaimant &&
            status !== 'completed' &&
            status !== 'withdrawn' &&
            workflowStatus !== 'RETURNED' &&
            workflowStatus !== 'CANCELLED' && (
              <button type="button" disabled={busy} onClick={withdrawClaim} className="btn-secondary py-1.5 text-xs">
                Cancel claim
              </button>
            )}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {error}
        </p>
      )}
      {msgNotice && (
        <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
          {msgNotice}
        </p>
      )}

      {isLostOffer && offerNote && (
        <section className="bento border-amber-200 bg-amber-50/40 text-xs text-amber-950">
          <p className="font-semibold">Finder&apos;s note</p>
          <p className="mt-1 text-amber-900">{offerNote}</p>
        </section>
      )}

      {isLostOffer && isFinder && workflowStatus === 'PENDING_VERIFICATION' && (
        <section className="bento border-slate-200 bg-slate-50 text-xs text-slate-700">
          <p className="font-semibold text-navy">Waiting for owner verification</p>
          <p className="mt-1">
            We notified the lost item owner to answer your secret question. Once they answer correctly, they will show a 10-minute QR code for you to scan with <strong>Scan Owner QR</strong>.
          </p>
        </section>
      )}

      {/* Step 1: Pending Finder Question verification */}
      {isClaimant && workflowStatus === 'PENDING_VERIFICATION' && qaQuestion && (
        <form onSubmit={submitVerificationAnswer} className="bento space-y-3 border-amber-300 bg-amber-50/40">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-amber-950">
              Complete Ownership Verification
            </h2>
            <Badge text={`${attemptsLeft}/3 attempts left`} tone={isLocked ? 'danger' : 'warning'} />
          </div>
          <label className="block text-sm font-medium text-amber-950">
            {qaQuestion}
            <input
              required
              disabled={isLocked || busy}
              value={verifyAnswer}
              onChange={(e) => setVerifyAnswer(e.target.value)}
              className="field mt-1.5"
              placeholder="Type your answer (case-insensitive)…"
            />
          </label>
          <button type="submit" disabled={isLocked || busy} className="btn-accent text-xs">
            {busy ? 'Checking…' : 'Verify Answer'}
          </button>
        </form>
      )}

      {/* Step 2: Single-use 10-minute Handover QR Panel (Claimant) */}
      {canGenerateQr && (
        <section className="bento space-y-4 border-emerald-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-navy">
                <ShieldCheck size={18} className="text-emerald-600" />
                Single-Use Handover QR
              </h2>
              <p className="text-xs text-slate-500">
                Meet the Finder on campus and let them scan this QR to complete handover. Expires automatically in 10 minutes.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={generateQr}
              className={qrDataUrl && !qrExpired ? 'btn-secondary text-xs' : 'btn-accent text-xs'}
            >
              {qrDataUrl ? <RefreshCw size={13} /> : <QrCode size={13} />}
              {qrDataUrl ? (qrExpired ? 'Regenerate Expired QR' : 'Regenerate QR') : 'Generate Handover QR'}
            </button>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center gap-3 rounded-3xl border border-navy/[0.06] bg-paper p-6 text-center sm:flex-row sm:text-left">
              <div className={`overflow-hidden rounded-2xl border bg-white p-2 shadow-sm ${qrExpired ? 'opacity-35 grayscale' : ''}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- generated server-side QR data URL */}
                <img src={qrDataUrl} alt="Single-use handover QR code" className="h-44 w-44" />
              </div>
              <div className="space-y-2">
                <Badge
                  text={qrExpired ? 'Expired — regenerate' : `Expires in ${mm}:${ss}`}
                  tone={qrExpired ? 'danger' : secondsLeft <= 120 ? 'warning' : 'success'}
                />
                <p className="text-xs text-slate-600">
                  Zero personal info or secret answers are embedded in this QR. It becomes invalid immediately after the Finder completes handover.
                </p>
                {qrPayload && !qrExpired && (
                  <p className="break-all rounded-xl bg-white px-3 py-1.5 font-mono text-[10px] text-slate-500">
                    Token: {qrPayload}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {answers && answers.length > 0 && (
        <section className="bento space-y-2">
          <h2 className="font-display text-base font-semibold">Ownership verification record</h2>
          {answers.map((a, i) => (
            <p key={i} className="text-xs text-slate-600">
              <strong className="text-navy">{a.prompt}</strong>: {a.answer}
            </p>
          ))}
        </section>
      )}

      {/* Moderated claim chat */}
      <section className="bento space-y-3">
        <div>
          <h2 className="font-display text-base font-semibold">Moderated claim chat</h2>
          <p className="text-xs text-slate-500">
            Phone numbers and emails are redacted automatically in claim chat for safety.
          </p>
        </div>

        <div className="max-h-72 space-y-2 overflow-y-auto rounded-2xl bg-paper p-3">
          {messages.length === 0 ? (
            <p className="text-xs text-slate-500">No messages yet.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="rounded-2xl border border-navy/[0.06] bg-white p-3 text-sm">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-semibold uppercase">{m.senderRoleLabel}</span>
                  <span>{m.createdAt}</span>
                </div>
                <p className="mt-1 text-xs text-navy">{m.body}</p>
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
          <button type="submit" disabled={busy} className="btn shrink-0 text-xs">
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
