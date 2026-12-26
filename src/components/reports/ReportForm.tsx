'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CampusMap } from '@/components/map/CampusMap';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import {
  ITEM_CATEGORIES,
  type CustodyType,
  type DuplicateCandidate,
  type ItemCondition,
  type ItemKind,
} from '@/types';

export function ReportForm({ kind }: { kind: ItemKind }) {
  const router = useRouter();
  const [locationId, setLocationId] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function finalizeSubmit(payload: Record<string, unknown>) {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { item: { id: string } };
        error?: { message?: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.ok) {
        const detailText = body.error?.details
          ? Object.entries(body.error.details)
              .flatMap(([field, msgs]) => msgs.map((m) => `${field}: ${m}`))
              .join(' ')
          : '';
        setErrorMsg(
          detailText ||
            body.error?.message ||
            'Unable to submit report. Make sure you are signed in and verified.'
        );
        return;
      }

      setPendingPayload(null);
      setDuplicates([]);
      setStatusMsg('Report submitted for admin review!');
      router.push('/dashboard');
      router.refresh();
    } catch {
      setErrorMsg('Network error submitting report.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!locationId) {
      setErrorMsg('Please select a campus location from the dropdown or map.');
      return;
    }

    const fd = new FormData(e.currentTarget);
    const customPrompt = String(fd.get('verificationPrompt') ?? '').trim();
    const custodyNote = String(fd.get('custodyLocationNote') ?? '').trim();
    const conditionRaw = String(fd.get('condition') ?? '').trim();

    const payload: Record<string, unknown> = {
      kind,
      name: String(fd.get('name') ?? '').trim(),
      category: String(fd.get('category') ?? ITEM_CATEGORIES[0]),
      publicDescription: String(fd.get('publicDescription') ?? '').trim(),
      campusLocationId: locationId,
      eventDate: String(fd.get('eventDate') ?? ''),
      eventTimeExact: String(fd.get('eventTimeExact') ?? '') || null,
      attributes: {
        color: String(fd.get('color') ?? '').trim() || undefined,
        brand: String(fd.get('brand') ?? '').trim() || undefined,
      },
      condition: conditionRaw ? (conditionRaw as ItemCondition) : null,
      isHighValue: fd.get('isHighValue') === 'on',
      identifyingDetails: String(fd.get('identifyingDetails') ?? '').trim(),
      verificationPrompts: customPrompt ? [customPrompt] : [],
      custodyType:
        kind === 'found'
          ? (String(fd.get('custodyType') ?? 'with_finder') as CustodyType)
          : null,
      custodyLocationNote: kind === 'found' && custodyNote ? custodyNote : null,
      contactPreference:
        kind === 'lost'
          ? (String(fd.get('contactPreference') ?? 'in_app') as 'in_app' | 'email' | 'phone')
          : 'in_app',
    };

    // Duplicate pre-check before saving
    setBusy(true);
    try {
      const dupRes = await fetch('/api/items/duplicate-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          name: payload.name,
          category: payload.category,
          campusLocationId: locationId,
          eventDate: payload.eventDate,
        }),
      });
      if (dupRes.ok) {
        const dupBody = (await dupRes.json()) as {
          ok: boolean;
          data?: { candidates?: DuplicateCandidate[] };
        };
        const found = dupBody.data?.candidates ?? [];
        if (found.length > 0) {
          setDuplicates(found);
          setPendingPayload(payload);
          setBusy(false);
          return;
        }
      }
    } catch {
      // Proceed cleanly to server submission (server also runs duplicate checks).
    }
    setBusy(false);
    await finalizeSubmit(payload);
  }

  return (
    <form onSubmit={handleSubmit} className="wrap max-w-2xl space-y-4">
      <div>
        <h1 className="text-3xl font-extrabold">Report a {kind} item</h1>
        <p className="mt-1 text-sm text-navy/75">
          Do not include phone numbers, roll numbers, or serial numbers in the public fields.
        </p>
      </div>

      <label className="block text-sm font-medium">
        Item title (public)
        <input
          name="name"
          required
          minLength={3}
          maxLength={100}
          className="field mt-1"
          placeholder="e.g., Black Casio calculator"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Category
          <select name="category" className="field mt-1" defaultValue={ITEM_CATEGORIES[0]}>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Date {kind}
          <input name="eventDate" type="date" required className="field mt-1" />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <label className="block text-sm font-medium">
          Approx. time
          <input name="eventTimeExact" type="time" className="field mt-1" />
        </label>
        <label className="block text-sm font-medium">
          Color
          <input name="color" maxLength={40} className="field mt-1" placeholder="Black" />
        </label>
        <label className="block text-sm font-medium">
          Brand
          <input name="brand" maxLength={60} className="field mt-1" placeholder="Casio" />
        </label>
        <label className="block text-sm font-medium">
          Condition
          <select name="condition" className="field mt-1" defaultValue={kind === 'found' ? 'good' : ''}>
            <option value="">Unspecified</option>
            <option value="new">New</option>
            <option value="good">Good</option>
            <option value="fair">Fair</option>
            <option value="damaged">Damaged</option>
          </select>
        </label>
      </div>

      <label className="block text-sm font-medium">
        Description (public — auto-scrubbed of phone/email/roll patterns)
        <textarea
          name="publicDescription"
          required
          minLength={10}
          maxLength={1000}
          rows={3}
          className="field mt-1"
        />
      </label>

      <label className="block text-sm font-medium">
        Hidden identifying details (private — reviewers only)
        <textarea
          name="identifyingDetails"
          required
          minLength={5}
          maxLength={1000}
          rows={2}
          className="field mt-1"
          placeholder="Stickers, scratches, serial number, contents inside…"
        />
      </label>

      <label className="block text-sm font-medium">
        Optional ownership verification question for claimants (private)
        <input
          name="verificationPrompt"
          maxLength={200}
          className="field mt-1"
          placeholder="e.g., What wallpaper or sticker is on the cover?"
        />
      </label>

      <label className="block text-sm font-medium">
        Item photograph (JPEG / PNG / WebP, max 5 MB preview)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="field mt-1"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && file.size > 5 * 1024 * 1024) {
              setErrorMsg('Photo must be 5 MB or smaller.');
              e.target.value = '';
              return;
            }
            setPreviewUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return file ? URL.createObjectURL(file) : null;
            });
          }}
        />
      </label>
      {previewUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- local blob preview URL
        <img src={previewUrl} alt="Selected item preview" className="max-h-48 rounded-lg border border-navy/15" />
      )}

      {kind === 'found' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Where is the item right now? (private)
            <select name="custodyType" className="field mt-1" defaultValue="with_finder">
              <option value="with_finder">With me</option>
              <option value="department_office">Handed to department office</option>
              <option value="security_desk">With Main Gate security desk</option>
              <option value="lost_found_office">Campus Lost & Found office</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Custody note (private, optional)
            <input name="custodyLocationNote" maxLength={250} className="field mt-1" placeholder="Desk / room reference" />
          </label>
        </div>
      ) : (
        <label className="block text-sm font-medium">
          Contact preference (private)
          <select name="contactPreference" className="field mt-1" defaultValue="in_app">
            <option value="in_app">In-app moderated chat (recommended)</option>
            <option value="email">Email (shared only after approval)</option>
            <option value="phone">Phone (shared only after approval)</option>
          </select>
        </label>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input name="isHighValue" type="checkbox" className="h-4 w-4 accent-blue" />
        High-value item (forces wider public fuzzing & stricter claim review)
      </label>

      <div className="space-y-3">
        <label className="block text-sm font-medium">
          Campus location (select from dropdown or click on the map below)
          <select
            name="campusLocationId"
            required
            className="field mt-1"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
          >
            <option value="">Choose a campus location…</option>
            {DEFAULT_CAMPUS_LOCATIONS.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
                {loc.isStaffedHandoverSpot ? ' (Staffed Desk)' : ''}
              </option>
            ))}
          </select>
        </label>
        <CampusMap
          selectedLocationId={locationId || undefined}
          onSelectLocation={setLocationId}
          selectionMode
        />
      </div>

      {/* Duplicate Pre-Check Confirmation Dialog */}
      {duplicates.length > 0 && pendingPayload && (
        <div
          role="dialog"
          aria-label="Possible duplicate reports detected"
          className="space-y-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <h2 className="font-bold">Possible duplicate report(s) found</h2>
          <ul className="space-y-1">
            {duplicates.map((d) => (
              <li key={d.itemId} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2">
                <span>
                  <strong>{d.name}</strong> ({d.similarity}% similar) — {d.locationLabel}, {d.eventDate}
                </span>
                <Link href={`/item/${d.itemId}`} className="text-xs font-semibold text-blue underline">
                  View existing
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => finalizeSubmit(pendingPayload)}
              className="btn py-1.5 text-xs"
            >
              Submit Anyway
            </button>
            <button
              type="button"
              onClick={() => {
                setDuplicates([]);
                setPendingPayload(null);
              }}
              className="btn-secondary py-1.5 text-xs"
            >
              Go Back & Edit
            </button>
          </div>
        </div>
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

      <button type="submit" disabled={busy} className="btn w-full">
        {busy ? 'Checking & submitting…' : `Submit ${kind} report`}
      </button>
    </form>
  );
}
