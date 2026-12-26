'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ImagePlus, X } from 'lucide-react';
import { CampusMap } from '@/components/map/CampusMap';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import { compressImageForUpload } from '@/lib/utils/compressImage';
import {
  ITEM_CATEGORIES,
  type CustodyType,
  type DuplicateCandidate,
  type ItemCondition,
  type ItemKind,
  type ItemPhoto,
} from '@/types';

interface SelectedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

export function ReportForm({ kind }: { kind: ItemKind }) {
  const router = useRouter();
  const [locationId, setLocationId] = useState('');
  const [selectedPhotos, setSelectedPhotos] = useState<SelectedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    return () => {
      for (const p of selectedPhotos) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addPhotos(fileList: FileList | null) {
    if (!fileList) return;
    setErrorMsg(null);
    const incoming = Array.from(fileList);
    const remainingSlots = 3 - selectedPhotos.length;
    if (remainingSlots <= 0) {
      setErrorMsg('You can attach up to 3 photos per report.');
      return;
    }

    const accepted: SelectedPhoto[] = [];
    for (const file of incoming.slice(0, remainingSlots)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setErrorMsg('Only JPEG, PNG, or WebP images are supported.');
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setErrorMsg('Each source photo must be 10 MB or smaller.');
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (accepted.length > 0) {
      setSelectedPhotos((prev) => [...prev, ...accepted]);
    }
  }

  function removePhoto(id: string) {
    setSelectedPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  async function uploadSelectedPhotos(itemName: string): Promise<ItemPhoto[]> {
    const uploaded: ItemPhoto[] = [];
    for (let i = 0; i < selectedPhotos.length; i++) {
      const entry = selectedPhotos[i]!;
      setProgressLabel(`Optimizing & uploading photo ${i + 1} of ${selectedPhotos.length}…`);
      const compressed = await compressImageForUpload(entry.file, {
        maxDimension: 960,
        quality: 0.78,
      });

      const fd = new FormData();
      fd.append('file', compressed);
      fd.append('alt', itemName || 'Item photograph');

      const res = await fetch('/api/uploads/photo', {
        method: 'POST',
        body: fd,
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { photo?: ItemPhoto };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok || !body.data?.photo) {
        throw new Error(
          body.error?.message || `Photo ${i + 1} failed to upload. Please try again.`
        );
      }
      uploaded.push(body.data.photo);
    }
    return uploaded;
  }

  async function finalizeSubmit(payload: Record<string, unknown>) {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let photos: ItemPhoto[] = [];
      if (selectedPhotos.length > 0) {
        photos = await uploadSelectedPhotos(String(payload.name ?? 'Item photograph'));
      }

      setProgressLabel('Submitting report…');
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          ...(photos.length > 0 ? { photos } : {}),
        }),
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
      setStatusMsg('Report & photos submitted for admin review!');
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Network error submitting report.'
      );
    } finally {
      setProgressLabel(null);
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
    const verificationQuestion = String(fd.get('verificationQuestion') ?? '').trim();
    const verificationAnswer = String(fd.get('verificationAnswer') ?? '').trim();
    const custodyNote = String(fd.get('custodyLocationNote') ?? '').trim();
    const conditionRaw = String(fd.get('condition') ?? '').trim();

    if (kind === 'found' && (verificationQuestion.length < 8 || verificationAnswer.length < 2)) {
      setErrorMsg(
        'Please enter a clear ownership verification question (8+ chars) and correct answer (2+ chars).'
      );
      return;
    }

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
      verificationPrompts:
        kind === 'found' && verificationQuestion
          ? [verificationQuestion]
          : customPrompt
            ? [customPrompt]
            : [],
      ...(kind === 'found'
        ? { verificationQuestion, verificationAnswer }
        : {}),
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

    // Duplicate pre-check before uploading photos or saving
    setBusy(true);
    setProgressLabel('Checking for duplicates…');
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
          setProgressLabel(null);
          setBusy(false);
          return;
        }
      }
    } catch {
      // Proceed cleanly to server submission.
    }
    setProgressLabel(null);
    setBusy(false);
    await finalizeSubmit(payload);
  }

  return (
    <div className="wrap max-w-3xl space-y-5">
      <div className="bento">
        <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">
          Report a <span className={kind === 'lost' ? 'text-rose-600' : 'text-emerald-600'}>{kind}</span> item
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Do not include phone numbers, roll numbers, or serial numbers in public fields. Photos are auto-compressed for fast loading.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bento space-y-5">
        <label className="block text-xs font-semibold text-slate-700">
          Item title (public) *
          <input
            name="name"
            required
            minLength={3}
            maxLength={100}
            className="field mt-1.5"
            placeholder="e.g., Black Casio FX-991EX calculator"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">
            Category *
            <select name="category" className="field mt-1.5" defaultValue={ITEM_CATEGORIES[0]}>
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Date {kind} *
            <input name="eventDate" type="date" required className="field mt-1.5" />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block text-xs font-semibold text-slate-700">
            Approx. time
            <input name="eventTimeExact" type="time" className="field mt-1.5" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Color
            <input name="color" maxLength={40} className="field mt-1.5" placeholder="Black" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Brand
            <input name="brand" maxLength={60} className="field mt-1.5" placeholder="Casio" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Condition
            <select name="condition" className="field mt-1.5" defaultValue={kind === 'found' ? 'good' : ''}>
              <option value="">Unspecified</option>
              <option value="new">New</option>
              <option value="good">Good</option>
              <option value="fair">Fair</option>
              <option value="damaged">Damaged</option>
            </select>
          </label>
        </div>

        <label className="block text-xs font-semibold text-slate-700">
          Public description (auto-scrubbed of phone/email/roll patterns) *
          <textarea
            name="publicDescription"
            required
            minLength={10}
            maxLength={1000}
            rows={3}
            className="field mt-1.5"
          />
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          Hidden identifying details (private — reviewers only) *
          <textarea
            name="identifyingDetails"
            required
            minLength={5}
            maxLength={1000}
            rows={2}
            className="field mt-1.5"
            placeholder="Stickers, scratches, serial number, contents inside…"
          />
        </label>

        {kind === 'found' ? (
          <div className="space-y-3 rounded-3xl border border-amber-300/70 bg-amber-50/50 p-4">
            <div>
              <h2 className="font-display text-sm font-bold text-amber-950">
                Owner Verification Question &amp; Answer (Required)
              </h2>
              <p className="mt-0.5 text-[11px] text-amber-900/80">
                Ask something only the genuine owner knows (e.g., &ldquo;What sticker is on the back of this bottle?&rdquo;). The answer is salted &amp; hashed server-side and NEVER shown publicly.
              </p>
            </div>
            <label className="block text-xs font-semibold text-amber-950">
              Verification question *
              <input
                name="verificationQuestion"
                required
                minLength={8}
                maxLength={200}
                className="field mt-1.5"
                placeholder="e.g., What sticker is attached to the back of this bottle?"
              />
            </label>
            <label className="block text-xs font-semibold text-amber-950">
              Correct answer (hidden &amp; hashed — case-insensitive) *
              <PasswordInput
                name="verificationAnswer"
                required
                minLength={2}
                maxLength={100}
                autoComplete="off"
                className="field mt-1.5"
                placeholder="e.g., Batman"
              />
            </label>
            <p className="text-[10px] text-amber-900/70">
              Once the owner answers correctly, they can immediately generate a single-use QR code for you to scan and complete handover.
            </p>
          </div>
        ) : (
          <label className="block text-xs font-semibold text-slate-700">
            Optional extra clue prompt (private)
            <input
              name="verificationPrompt"
              maxLength={200}
              className="field mt-1.5"
              placeholder="e.g., What wallpaper or sticker is on the cover?"
            />
          </label>
        )}

        {/* REAL PHOTO UPLOAD DROPZONE (up to 3 compressed photos) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Item photographs (up to 3 · JPEG / PNG / WebP)
            </span>
            <span className="text-[11px] text-slate-400">
              {selectedPhotos.length}/3 selected
            </span>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-amber-500/30 bg-amber-50/40 px-4 py-6 text-center transition hover:border-amber-500/60 hover:bg-amber-50/70">
            <span className="icon-tile">
              <ImagePlus size={18} />
            </span>
            <span className="text-xs font-semibold text-navy">
              Click to add photo(s) from device
            </span>
            <span className="text-[11px] text-slate-500">
              Auto-resized &amp; uploaded securely so listings load quickly
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => {
                addPhotos(e.target.files);
                e.target.value = '';
              }}
            />
          </label>

          {selectedPhotos.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {selectedPhotos.map((p) => (
                <div
                  key={p.id}
                  className="relative overflow-hidden rounded-2xl border border-navy/[0.08] bg-paper"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                  <img
                    src={p.previewUrl}
                    alt="Selected item preview"
                    className="h-28 w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => removePhoto(p.id)}
                    className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-navy/85 text-white transition hover:bg-rose-600"
                  >
                    <X size={13} />
                  </button>
                  <p className="truncate px-2 py-1 text-[10px] text-slate-500">
                    {(p.file.size / 1024).toFixed(0)} KB
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {kind === 'found' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-700">
              Where is the item right now? (private)
              <select name="custodyType" className="field mt-1.5" defaultValue="with_finder">
                <option value="with_finder">With me</option>
                <option value="department_office">Handed to department office</option>
                <option value="security_desk">With Main Gate security desk</option>
                <option value="lost_found_office">Campus Lost &amp; Found office</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Custody note (private, optional)
              <input name="custodyLocationNote" maxLength={250} className="field mt-1.5" placeholder="Desk / room reference" />
            </label>
          </div>
        ) : (
          <label className="block text-xs font-semibold text-slate-700">
            Contact preference (private)
            <select name="contactPreference" className="field mt-1.5" defaultValue="in_app">
              <option value="in_app">In-app moderated chat (recommended)</option>
              <option value="email">Email (shared only after approval)</option>
              <option value="phone">Phone (shared only after approval)</option>
            </select>
          </label>
        )}

        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input name="isHighValue" type="checkbox" className="h-4 w-4 accent-amber-500" />
          High-value item (forces wider public fuzzing &amp; stricter claim review)
        </label>

        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-700">
            Campus location (select from dropdown or click on the map below) *
            <select
              name="campusLocationId"
              required
              className="field mt-1.5"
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
            className="space-y-3 rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <h2 className="font-semibold">Possible duplicate report(s) found</h2>
            <ul className="space-y-1.5">
              {duplicates.map((d) => (
                <li key={d.itemId} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-2.5 text-xs">
                  <span>
                    <strong>{d.name}</strong> ({d.similarity}% similar) — {d.locationLabel}, {d.eventDate}
                  </span>
                  <Link href={`/item/${d.itemId}`} className="font-semibold text-amber-700 underline">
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
                Go Back &amp; Edit
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
            {statusMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className={kind === 'found' ? 'btn-accent w-full py-3' : 'btn w-full py-3'}
        >
          {busy ? progressLabel || 'Submitting…' : `Submit ${kind} report`}
        </button>
      </form>
    </div>
  );
}
