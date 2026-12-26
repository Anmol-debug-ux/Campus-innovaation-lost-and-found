'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { CampusMap } from '@/components/map/CampusMap';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import {
  ITEM_CATEGORIES,
  type CustodyType,
  type DuplicateCandidate,
  type ItemKind,
} from '@/types';

export function ReportForm({ kind }: { kind: ItemKind }) {
  const router = useRouter();
  const [locationId, setLocationId] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Clean up object URL to avoid memory leaks (fixes lostlink-frontend audit bug).
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!locationId) {
      setErrorMsg('Please select an approximate campus zone on the map.');
      return;
    }

    const fd = new FormData(e.currentTarget);
    const payload = {
      kind,
      name: String(fd.get('name') ?? ''),
      category: String(fd.get('category') ?? ITEM_CATEGORIES[0]),
      publicDescription: String(fd.get('publicDescription') ?? ''),
      campusLocationId: locationId,
      eventDate: String(fd.get('eventDate') ?? ''),
      eventTimeExact: String(fd.get('eventTimeExact') ?? '') || null,
      attributes: {
        color: String(fd.get('color') ?? '') || undefined,
        brand: String(fd.get('brand') ?? '') || undefined,
      },
      isHighValue: fd.get('isHighValue') === 'on',
      identifyingDetails: String(fd.get('identifyingDetails') ?? ''),
      custodyType:
        kind === 'found'
          ? (String(fd.get('custodyType') ?? 'with_finder') as CustodyType)
          : null,
      contactPreference:
        kind === 'lost'
          ? (String(fd.get('contactPreference') ?? 'in_app') as 'in_app' | 'email' | 'phone')
          : 'in_app',
    };

    setBusy(true);
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { item: { id: string }; potentialDuplicates: DuplicateCandidate[] };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok) {
        setErrorMsg(body.error?.message || 'Unable to submit report. Make sure you are signed in and verified.');
        return;
      }

      if (body.data?.potentialDuplicates?.length) {
        setDuplicates(body.data.potentialDuplicates);
      }

      setStatusMsg('Report submitted for admin review! Public listing will appear after moderation.');
      router.push('/dashboard');
      router.refresh();
    } catch {
      setErrorMsg('Network error submitting report.');
    } finally {
      setBusy(false);
    }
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
        <input name="name" required minLength={3} maxLength={100} className="field mt-1" placeholder="e.g., Black Casio calculator" />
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

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm font-medium">
          Approx. time (private)
          <input name="eventTimeExact" type="time" className="field mt-1" />
        </label>
        <label className="block text-sm font-medium">
          Color (optional)
          <input name="color" maxLength={40} className="field mt-1" placeholder="Black" />
        </label>
        <label className="block text-sm font-medium">
          Brand (optional)
          <input name="brand" maxLength={60} className="field mt-1" placeholder="Casio" />
        </label>
      </div>

      <label className="block text-sm font-medium">
        Description (public — auto-scrubbed of phone/email/roll patterns)
        <textarea name="publicDescription" required minLength={10} maxLength={1000} rows={3} className="field mt-1" />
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
        Item photograph (JPEG / PNG / WebP, max 5 MB; Storage upload activates after Firebase setup)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="field mt-1"
          onChange={(e) => {
            const file = e.target.files?.[0];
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
        <label className="block text-sm font-medium">
          Where is the item right now? (private)
          <select name="custodyType" className="field mt-1" defaultValue="with_finder">
            <option value="with_finder">With me</option>
            <option value="department_office">Handed to department office</option>
            <option value="security_desk">With Main Gate security desk</option>
            <option value="lost_found_office">Campus Lost & Found office</option>
          </select>
        </label>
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
        High-value item (forces wider public map fuzzing & stricter claim review)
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

      {duplicates.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Similar active reports found: {duplicates.map((d) => `${d.name} (${d.similarity}%)`).join(', ')}.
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
        {busy ? 'Submitting…' : `Submit ${kind} report`}
      </button>
    </form>
  );
}
