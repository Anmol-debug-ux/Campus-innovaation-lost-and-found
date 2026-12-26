'use client';

import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui';
import { CampusMap } from '@/components/map/CampusMap';
import type { AbuseReason, MatchCandidate, PrivateItemDetails, PublicItemReport } from '@/types';

export function ItemDetailClient({
  item,
  privateDetails,
  matches,
  isOwner,
  isAuthenticated,
}: {
  item: PublicItemReport;
  privateDetails?: PrivateItemDetails;
  matches: MatchCandidate[];
  isOwner: boolean;
  isAuthenticated: boolean;
}) {
  const [claimOpen, setClaimOpen] = useState(false);
  const [abuseOpen, setAbuseOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [abuseReason, setAbuseReason] = useState<AbuseReason>('fake_listing');
  const [abuseDetails, setAbuseDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prompts = privateDetails?.verificationPrompts?.length
    ? privateDetails.verificationPrompts
    : ['Describe a unique mark, serial detail, or hidden content only the owner knows.'];

  async function submitClaim(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          answers: [{ prompt: prompts[0]!, answer }],
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (!res.ok || !body.ok) {
        setErrorMsg(body.error?.message || 'Unable to submit claim.');
        return;
      }
      setStatusMsg('Ownership claim submitted. An admin will review your private verification answer.');
      setClaimOpen(false);
      setAnswer('');
    } catch {
      setErrorMsg('Network error submitting claim.');
    } finally {
      setBusy(false);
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
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Badge text={item.kind} />
          <Badge text={item.category} tone="neutral" />
          <Badge text={item.status} tone="found" />
        </div>
        <h1 className="text-3xl font-extrabold">{item.name}</h1>
        <p className="text-navy/85">{item.publicDescription}</p>
        <p className="text-sm text-navy/65">
          Area: <strong>{item.locationLabel}</strong> (~{item.approxGeo.radiusMeters} m public radius) · Date:{' '}
          <strong>{item.eventDate}</strong> · Time window: <strong>{item.approxTimeSlot}</strong>
        </p>
      </div>

      {privateDetails && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm">
          <h2 className="font-bold text-amber-950">Private details (owner / reviewer only)</h2>
          <p className="mt-1 text-amber-900">{privateDetails.identifyingDetails}</p>
          {privateDetails.custodyType && (
            <p className="mt-1 text-amber-900">
              Custody: <strong>{privateDetails.custodyType.replace(/_/g, ' ')}</strong>
            </p>
          )}
        </section>
      )}

      <CampusMap items={[item]} selectedLocationId={item.campusLocationId} showControls={false} />

      <div className="flex flex-wrap gap-3">
        {!isOwner && item.kind === 'found' && isAuthenticated && (
          <button type="button" className="btn" onClick={() => setClaimOpen((v) => !v)}>
            Request ownership claim
          </button>
        )}
        {!isAuthenticated && item.kind === 'found' && (
          <a href={`/login/student?next=/item/${item.id}`} className="btn">
            Log in to claim
          </a>
        )}
        {isAuthenticated && (
          <button type="button" className="btn-secondary" onClick={() => setAbuseOpen((v) => !v)}>
            Report suspicious listing
          </button>
        )}
      </div>

      {claimOpen && (
        <form onSubmit={submitClaim} className="max-w-lg space-y-3 rounded-xl border border-navy/15 bg-white p-5">
          <h2 className="text-lg font-bold">Ownership verification</h2>
          <label className="block text-sm font-medium">
            {prompts[0]}
            <textarea
              required
              minLength={5}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              className="field mt-1"
              rows={3}
            />
          </label>
          <p className="text-xs text-navy/65">
            Your answer is stored privately and visible only to you and authorized reviewers.
          </p>
          <button type="submit" disabled={busy} className="btn">
            {busy ? 'Submitting…' : 'Submit claim'}
          </button>
        </form>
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
              <div key={m.id} className="tag space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Badge text={`${m.confidence} confidence`} tone={m.confidence === 'high' ? 'success' : 'warning'} />
                  <span className="text-xs font-bold">{m.score}/100</span>
                </div>
                <ul className="list-disc pl-4 text-xs text-navy/75">
                  {m.explanations.map((ex, i) => (
                    <li key={i}>{ex.label}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
