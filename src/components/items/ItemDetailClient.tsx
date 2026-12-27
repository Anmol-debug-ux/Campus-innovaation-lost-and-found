'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { CampusMap } from '@/components/map/CampusMap';
import type { AbuseReason, MatchCandidate, PrivateItemDetails, PublicItemReport } from '@/types';

export function ItemDetailClient({
  item: initialItem,
  privateDetails,
  matches: initialMatches,
  isOwner,
  isAuthenticated,
}: {
  item: PublicItemReport;
  privateDetails?: PrivateItemDetails;
  matches: MatchCandidate[];
  isOwner: boolean;
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const [item, setItem] = useState(initialItem);
  const [matches, setMatches] = useState(initialMatches);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [claimOpen, setClaimOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerQuestion, setOfferQuestion] = useState('');
  const [offerAnswer, setOfferAnswer] = useState('');
  const [offerNote, setOfferNote] = useState('');
  const [qaOpen, setQaOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [abuseOpen, setAbuseOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [qaMeta, setQaMeta] = useState<{
    hasQuestion: boolean;
    question: string | null;
    attemptsRemaining: number;
    isLocked: boolean;
    lockedUntilMs: number | null;
  } | null>(null);
  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [claimSuccessId, setClaimSuccessId] = useState<string | null>(null);
  const [abuseReason, setAbuseReason] = useState<AbuseReason>('fake_listing');
  const [abuseDetails, setAbuseDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (item.kind !== 'found') return;
    let active = true;
    fetch(`/api/items/${item.id}/verification-question`)
      .then((r) => r.json())
      .then((b: { ok: boolean; data?: typeof qaMeta }) => {
        if (active && b.ok && b.data) {
          setQaMeta(b.data);
          if (b.data.question) setNewQuestion(b.data.question);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [item.id, item.kind]);

  const prompts = qaMeta?.question
    ? [qaMeta.question]
    : privateDetails?.verificationPrompts?.length
      ? privateDetails.verificationPrompts
      : ['Describe a unique mark, serial detail, or hidden content only the owner knows.'];

  async function submitClaim(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setClaimSuccessId(null);
    try {
      const res = await fetch('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          ...(qaMeta?.hasQuestion ? { verificationAnswer: answer } : {}),
          answers: [{ prompt: prompts[0]!, answer }],
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: {
          id?: string;
          verification?: {
            passed: boolean;
            message: string;
            attemptsRemaining: number;
            isLocked: boolean;
            lockedUntilMs: number | null;
          } | null;
        };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok) {
        setErrorMsg(body.error?.message || 'Unable to submit claim.');
        return;
      }

      if (body.data?.id) setClaimSuccessId(body.data.id);

      const ver = body.data?.verification;
      if (ver) {
        setQaMeta((prev) =>
          prev
            ? {
                ...prev,
                attemptsRemaining: ver.attemptsRemaining,
                isLocked: ver.isLocked,
                lockedUntilMs: ver.lockedUntilMs,
              }
            : prev
        );
        if (!ver.passed) {
          setErrorMsg(ver.message);
          setAnswer('');
          return;
        }
        setStatusMsg(ver.message);
      } else {
        setStatusMsg('Ownership claim submitted. Track it under Claims & Handovers.');
      }
      setClaimOpen(false);
      setAnswer('');
    } catch {
      setErrorMsg('Network error submitting claim.');
    } finally {
      setBusy(false);
    }
  }

  async function submitFoundOffer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setClaimSuccessId(null);
    try {
      const res = await fetch(`/api/items/${item.id}/found-offer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          verificationQuestion: offerQuestion,
          verificationAnswer: offerAnswer,
          ...(offerNote.trim() ? { note: offerNote.trim() } : {}),
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { id?: string };
        error?: { message?: string; details?: { claimId?: string[] } };
      };
      if (!res.ok || !body.ok || !body.data?.id) {
        const existingId = body.error?.details?.claimId?.[0];
        if (existingId) setClaimSuccessId(existingId);
        setErrorMsg(body.error?.message || 'Unable to submit found-item offer.');
        return;
      }
      setClaimSuccessId(body.data.id);
      setOfferOpen(false);
      setOfferQuestion('');
      setOfferAnswer('');
      setOfferNote('');
      setStatusMsg(
        'Owner notified! Once they answer your secret question correctly, they will show a 10-minute QR code for you to scan and complete return.'
      );
    } catch {
      setErrorMsg('Network error submitting found-item offer.');
    } finally {
      setBusy(false);
    }
  }

  async function submitUpdateQA(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/items/${item.id}/verification`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          verificationQuestion: newQuestion,
          verificationAnswer: newAnswer,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { question: string; invalidatedClaimsCount: number };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setErrorMsg(body.error?.message || 'Could not update verification Q&A.');
        return;
      }
      setQaMeta((prev) => ({
        hasQuestion: true,
        question: body.data!.question,
        attemptsRemaining: prev?.attemptsRemaining ?? 3,
        isLocked: false,
        lockedUntilMs: null,
      }));
      setNewAnswer('');
      setQaOpen(false);
      setStatusMsg(
        body.data.invalidatedClaimsCount > 0
          ? `Verification Q&A updated. ${body.data.invalidatedClaimsCount} pending verification claim(s) were cancelled and audited.`
          : 'Verification Q&A updated securely.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch(`/api/items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(fd.get('name') ?? '').trim(),
          publicDescription: String(fd.get('publicDescription') ?? '').trim(),
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { item: PublicItemReport };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setErrorMsg(body.error?.message || 'Unable to update report.');
        return;
      }
      setItem(body.data.item);
      setEditOpen(false);
      setStatusMsg(
        body.data.item.status === 'pending_review'
          ? 'Report updated and sent back for admin re-review.'
          : 'Report updated.'
      );
    } catch {
      setErrorMsg('Network error updating report.');
    } finally {
      setBusy(false);
    }
  }

  async function archiveReport() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: 'DELETE' });
      const body = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !body.ok) {
        setErrorMsg(body.error?.message || 'Unable to delete/archive report.');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setErrorMsg('Network error archiving report.');
    } finally {
      setBusy(false);
    }
  }

  async function dismissMatch(matchId: string) {
    const res = await fetch(`/api/matches/${matchId}/dismiss`, { method: 'POST' });
    if (res.ok) {
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
    }
  }

  async function submitAbuse(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/abuse-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'item',
          targetId: item.id,
          reason: abuseReason,
          details: abuseDetails,
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !body.ok) {
        setErrorMsg(body.error?.message || 'Could not submit abuse report.');
        return;
      }
      setStatusMsg('Abuse report logged for admin review.');
      setAbuseOpen(false);
      setAbuseDetails('');
    } catch {
      setErrorMsg('Network error submitting report.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap space-y-6">
      <div className="bento grid gap-6 md:grid-cols-12 md:items-start">
        {item.photoUrls?.length > 0 && (
          <div className="space-y-2 md:col-span-5">
            <div className="overflow-hidden rounded-3xl border border-navy/[0.06] bg-paper">
              {/* eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API */}
              <img
                src={item.photoUrls[activePhotoIdx]?.url ?? item.photoUrls[0]!.url}
                alt={item.photoUrls[activePhotoIdx]?.alt || item.name}
                className="h-64 w-full object-cover sm:h-72"
              />
            </div>
            {item.photoUrls.length > 1 && (
              <div className="flex gap-2">
                {item.photoUrls.map((p, idx) => (
                  <button
                    key={p.storagePath || idx}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`overflow-hidden rounded-2xl border-2 transition ${
                      idx === activePhotoIdx ? 'border-amber-500' : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API */}
                    <img src={p.url} alt={p.alt || item.name} className="h-14 w-14 object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className={`space-y-3 ${item.photoUrls?.length > 0 ? 'md:col-span-7' : 'md:col-span-12'}`}>
          <div className="flex flex-wrap gap-2">
            {item.reportCode && <Badge text={item.reportCode} tone="neutral" />}
            <Badge text={item.kind} />
            <Badge text={item.category} tone="neutral" />
            <Badge text={item.status} tone={item.status === 'approved' ? 'success' : 'warning'} />
            {item.condition && <Badge text={`Condition: ${item.condition}`} tone="neutral" />}
          </div>
          <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">{item.name}</h1>
          <p className="text-sm leading-relaxed text-slate-600">{item.publicDescription}</p>
          <p className="pt-1 text-xs text-slate-500">
            Area: <strong className="text-navy">{item.locationLabel}</strong> (~{item.approxGeo.radiusMeters} m public radius) · Date:{' '}
            <strong className="text-navy">{item.eventDate}</strong> · Window: <strong className="text-navy">{item.approxTimeSlot}</strong>
          </p>
        </div>
      </div>

      {privateDetails && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm">
          <h2 className="font-bold text-amber-950">Private details (owner / reviewer only)</h2>
          <p className="mt-1 text-amber-900">{privateDetails.identifyingDetails}</p>
          {privateDetails.custodyType && (
            <p className="mt-1 text-amber-900">
              Custody: <strong>{privateDetails.custodyType.replace(/_/g, ' ')}</strong>
              {privateDetails.custodyLocationNote ? ` — ${privateDetails.custodyLocationNote}` : ''}
            </p>
          )}
        </section>
      )}

      <CampusMap items={[item]} selectedLocationId={item.campusLocationId} showControls />

      <div className="flex flex-wrap gap-3">
        {!isOwner && item.kind === 'found' && item.status !== 'returned' && isAuthenticated && (
          <button type="button" className="btn" onClick={() => setClaimOpen((v) => !v)}>
            Request ownership claim
          </button>
        )}
        {!isAuthenticated && item.kind === 'found' && item.status !== 'returned' && (
          <a href={`/login/student?next=/item/${item.id}`} className="btn">
            Log in to claim
          </a>
        )}
        {!isOwner && item.kind === 'lost' && item.status !== 'returned' && isAuthenticated && (
          <button type="button" className="btn-accent" onClick={() => setOfferOpen((v) => !v)}>
            I Found This — Inform &amp; Return
          </button>
        )}
        {!isAuthenticated && item.kind === 'lost' && item.status !== 'returned' && (
          <a href={`/login/student?next=/item/${item.id}`} className="btn-accent">
            Log in if you found this
          </a>
        )}
        {isOwner && (
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditOpen((v) => !v)}>
              Edit report
            </button>
            {item.kind === 'found' && (
              <button type="button" className="btn-secondary" onClick={() => setQaOpen((v) => !v)}>
                Update Verification Q&amp;A
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={archiveReport}
              className="btn-secondary border-red-200 text-red-700 hover:border-red-500"
            >
              Archive / Delete report
            </button>
          </>
        )}
        {isAuthenticated && !isOwner && (
          <button type="button" className="btn-secondary" onClick={() => setAbuseOpen((v) => !v)}>
            Report suspicious listing
          </button>
        )}
      </div>

      {editOpen && isOwner && (
        <form onSubmit={submitEdit} className="max-w-lg space-y-3 rounded-xl border border-navy/15 bg-white p-5">
          <h2 className="text-lg font-bold">Edit report</h2>
          <p className="text-xs text-navy/65">
            Material edits to approved items automatically return to admin review.
          </p>
          <label className="block text-sm font-medium">
            Title
            <input name="name" defaultValue={item.name} required minLength={3} className="field mt-1" />
          </label>
          <label className="block text-sm font-medium">
            Public description
            <textarea
              name="publicDescription"
              defaultValue={item.publicDescription}
              required
              minLength={10}
              rows={3}
              className="field mt-1"
            />
          </label>
          <button type="submit" disabled={busy} className="btn">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      )}

      {qaOpen && isOwner && item.kind === 'found' && (
        <form onSubmit={submitUpdateQA} className="bento max-w-lg space-y-3 border-amber-300 bg-amber-50/40">
          <h2 className="font-display text-lg font-semibold text-amber-950">Update Verification Q&amp;A</h2>
          <p className="text-xs text-amber-900">
            Changing this after claims begin cancels pending verification sessions and logs an audit entry.
          </p>
          <label className="block text-xs font-semibold text-amber-950">
            Question
            <input
              required
              minLength={8}
              maxLength={200}
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              className="field mt-1"
            />
          </label>
          <label className="block text-xs font-semibold text-amber-950">
            New correct answer (hashed server-side)
            <PasswordInput
              required
              minLength={2}
              maxLength={100}
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
              className="field mt-1"
            />
          </label>
          <button type="submit" disabled={busy} className="btn-accent text-xs">
            Save Verification Q&amp;A
          </button>
        </form>
      )}

      {offerOpen && !isOwner && item.kind === 'lost' && (
        <form onSubmit={submitFoundOffer} className="bento max-w-lg space-y-3 border-amber-300 bg-amber-50/40">
          <div>
            <h2 className="font-display text-lg font-semibold text-amber-950">
              Inform Owner &amp; Return via Q&amp;A + QR
            </h2>
            <p className="mt-1 text-xs text-amber-900">
              Set a verification question that only the genuine owner can answer. Once they answer correctly, they get a 10-minute QR code for you to scan and confirm return.
            </p>
          </div>
          <label className="block text-xs font-semibold text-amber-950">
            Verification question for the owner *
            <input
              required
              minLength={8}
              maxLength={200}
              value={offerQuestion}
              onChange={(e) => setOfferQuestion(e.target.value)}
              placeholder="e.g., What sticker or keychain is attached to this item?"
              className="field mt-1"
            />
          </label>
          <label className="block text-xs font-semibold text-amber-950">
            Correct answer (stored hashed &amp; hidden) *
            <PasswordInput
              required
              minLength={2}
              maxLength={100}
              value={offerAnswer}
              onChange={(e) => setOfferAnswer(e.target.value)}
              placeholder="e.g., Batman"
              className="field mt-1"
            />
          </label>
          <label className="block text-xs font-semibold text-amber-950">
            Short message to owner (optional — phone/email auto-hidden)
            <textarea
              maxLength={300}
              rows={2}
              value={offerNote}
              onChange={(e) => setOfferNote(e.target.value)}
              placeholder="e.g., Kept safely near Central Library desk."
              className="field mt-1"
            />
          </label>
          <button type="submit" disabled={busy} className="btn-accent text-xs">
            {busy ? 'Sending offer…' : 'Send Question & Notify Owner'}
          </button>
        </form>
      )}

      {claimOpen && (
        <form onSubmit={submitClaim} className="bento max-w-lg space-y-3">
          <h2 className="font-display text-lg font-semibold">Ownership verification</h2>
          {qaMeta?.hasQuestion && (
            <p className="text-xs font-semibold text-amber-700">
              Attempts remaining: {qaMeta.attemptsRemaining}/3
              {qaMeta.isLocked ? ' · Temporarily locked (30 min)' : ''}
            </p>
          )}
          <label className="block text-sm font-medium">
            {prompts[0]}
            <input
              required
              minLength={2}
              maxLength={120}
              disabled={Boolean(qaMeta?.isLocked)}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              className="field mt-1.5"
              placeholder={qaMeta?.hasQuestion ? 'Type your answer (case-insensitive)…' : 'Describe proof…'}
            />
          </label>
          <p className="text-xs text-slate-500">
            Checked securely on the backend. We never reveal whether an answer is close or show the expected answer.
          </p>
          <button type="submit" disabled={busy || Boolean(qaMeta?.isLocked)} className="btn">
            {busy ? 'Verifying…' : 'Submit claim & verify'}
          </button>
        </form>
      )}

      {claimSuccessId && (
        <div className="bento flex flex-wrap items-center justify-between gap-3 border-emerald-300 bg-emerald-50/70">
          <p className="text-xs font-semibold text-emerald-950">
            Track verification status, chat, or generate your handover QR on your claim page.
          </p>
          <Link href={`/claims/${claimSuccessId}`} className="btn text-xs">
            Open Claim #{claimSuccessId.slice(0, 8)}
          </Link>
        </div>
      )}

      {abuseOpen && (
        <form onSubmit={submitAbuse} className="max-w-lg space-y-3 rounded-xl border border-red-200 bg-red-50/40 p-5">
          <h2 className="text-lg font-bold">Report abuse</h2>
          <select
            className="field"
            value={abuseReason}
            onChange={(e) => setAbuseReason(e.target.value as AbuseReason)}
          >
            <option value="fake_listing">Fake listing</option>
            <option value="spam">Spam</option>
            <option value="privacy_leak">Privacy leak</option>
            <option value="suspicious_claim">Suspicious claim</option>
            <option value="harassment">Harassment</option>
            <option value="other">Other</option>
          </select>
          <textarea
            required
            minLength={10}
            value={abuseDetails}
            onChange={(e) => setAbuseDetails(e.target.value)}
            placeholder="Describe why this listing needs moderation…"
            className="field"
            rows={3}
          />
          <button type="submit" disabled={busy} className="btn bg-red-800 hover:bg-red-900">
            Submit abuse report
          </button>
        </form>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {statusMsg}
        </p>
      )}

      {matches.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-extrabold">Suggested matches (rule-based)</h2>
          <p className="text-xs text-navy/65">
            Suggestions indicate similarity only — ownership is never confirmed automatically.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {matches.map((m) => (
              <div key={m.id} className="tag space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge text={`${m.confidence} confidence`} tone={m.confidence === 'high' ? 'success' : 'warning'} />
                  <span className="text-xs font-bold">{m.score}/100</span>
                </div>
                <ul className="list-disc pl-4 text-xs text-navy/75">
                  {m.explanations.map((ex, i) => (
                    <li key={i}>{ex.label}</li>
                  ))}
                </ul>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => dismissMatch(m.id)}
                    className="text-xs font-semibold text-navy/60 underline hover:text-red-700"
                  >
                    Dismiss suggestion
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
