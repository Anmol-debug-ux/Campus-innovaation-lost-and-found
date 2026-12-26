'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ITEM_CATEGORIES,
  type CampusLocation,
  type ContactPreference,
  type CustodyType,
  type DuplicateCandidate,
  type ItemCategory,
  type ItemKind,
} from '@/types';
import { DuplicateModal } from '@/components/reports/DuplicateModal';
import { PhotoUploader, type SelectedUploadFile } from '@/components/reports/PhotoUploader';
import { DEFAULT_MMMUT_CAMPUS_LOCATIONS } from '@/lib/workflows/campus';
import {
  checkDuplicates,
  createItemReport,
  fetchCampusLocations,
  getItemDetail,
  updateItemReport,
  WorkflowApiError,
} from '@/lib/workflows/client';
import { CUSTODY_LABELS, CUSTODY_TYPES, DEFAULT_OWNERSHIP_PROMPTS } from '@/lib/workflows/constants';
import { detectPublicPiiWarnings } from '@/lib/workflows/privacy';

interface ReportFormProps {
  kind: ItemKind;
  editItemId?: string;
}

export function ReportForm({ kind, editItemId }: ReportFormProps) {
  const router = useRouter();
  const [locations, setLocations] = useState<CampusLocation[]>([...DEFAULT_MMMUT_CAMPUS_LOCATIONS]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [publicDescription, setPublicDescription] = useState('');
  const [campusLocationId, setCampusLocationId] = useState('central-library');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTimeExact, setEventTimeExact] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [material, setMaterial] = useState('');
  const [isHighValue, setIsHighValue] = useState(false);
  const [identifyingDetails, setIdentifyingDetails] = useState('');
  const [verificationPromptText, setVerificationPromptText] = useState(
    DEFAULT_OWNERSHIP_PROMPTS.join('\n'),
  );
  const [custodyType, setCustodyType] = useState<CustodyType>('with_finder');
  const [custodyLocationNote, setCustodyLocationNote] = useState('');
  const [contactPreference, setContactPreference] = useState<ContactPreference>('in_app');
  const [selectedFiles, setSelectedFiles] = useState<SelectedUploadFile[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const piiWarnings = detectPublicPiiWarnings(publicDescription);

  useEffect(() => {
    let active = true;
    void fetchCampusLocations().then((data) => {
      if (active) setLocations(data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!editItemId) return;
    let active = true;
    void getItemDetail(editItemId)
      .then((res) => {
        if (!active) return;
        setName(res.item.name);
        setCategory(res.item.category);
        setPublicDescription(res.item.publicDescription);
        setCampusLocationId(res.item.campusLocationId);
        setEventDate(res.item.eventDate);
        setColor(res.item.attributes.color ?? '');
        setBrand(res.item.attributes.brand ?? '');
        setMaterial(res.item.attributes.material ?? '');
        setIsHighValue(res.item.isHighValue);
        if (res.privateDetails) {
          setIdentifyingDetails(res.privateDetails.identifyingDetails);
          setEventTimeExact(res.privateDetails.eventTimeExact ?? '');
          if (res.privateDetails.verificationPrompts.length > 0) {
            setVerificationPromptText(res.privateDetails.verificationPrompts.join('\n'));
          }
          if (res.privateDetails.custodyType) setCustodyType(res.privateDetails.custodyType);
          setCustodyLocationNote(res.privateDetails.custodyLocationNote ?? '');
          setContactPreference(res.privateDetails.contactPreference);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof WorkflowApiError ? err.message : 'Could not load report to edit.');
        }
      });
    return () => {
      active = false;
    };
  }, [editItemId]);

  function parsePrompts(): string[] {
    return verificationPromptText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length >= 5)
      .slice(0, 5);
  }

  async function executeSubmit() {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    setNotice(null);

    try {
      const attributes = {
        ...(color.trim() ? { color: color.trim() } : {}),
        ...(brand.trim() ? { brand: brand.trim() } : {}),
        ...(material.trim() ? { material: material.trim() } : {}),
      };
      const verificationPrompts = parsePrompts();

      if (editItemId) {
        const res = await updateItemReport(editItemId, {
          name: name.trim(),
          category,
          publicDescription: publicDescription.trim(),
          campusLocationId,
          eventDate,
          attributes,
          identifyingDetails: identifyingDetails.trim(),
          verificationPrompts,
          ...(kind === 'found'
            ? { custodyType, custodyLocationNote: custodyLocationNote.trim() || null }
            : {}),
        });
        router.push(`/item/${encodeURIComponent(res.item.id)}`);
        return;
      }

      if (selectedFiles.length > 0) {
        setNotice(
          'Note: selected photos passed client-side validation. Upload persistence connects via Developer 1’s /api/uploads/prepare & /api/uploads/finalize routes.',
        );
      }

      const res = await createItemReport({
        kind,
        name: name.trim(),
        category,
        publicDescription: publicDescription.trim(),
        campusLocationId,
        eventDate,
        eventTimeExact: eventTimeExact.trim() || null,
        attributes,
        isHighValue,
        identifyingDetails: identifyingDetails.trim(),
        verificationPrompts,
        custodyType: kind === 'found' ? custodyType : null,
        custodyLocationNote: kind === 'found' ? custodyLocationNote.trim() || null : null,
        contactPreference,
      });

      router.push(`/item/${encodeURIComponent(res.item.id)}`);
    } catch (err) {
      if (err instanceof WorkflowApiError) {
        setError(err.message);
        if (err.details) setFieldErrors(err.details);
      } else {
        setError('Could not save report. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (!editItemId) {
      try {
        const possible = await checkDuplicates({
          kind,
          name: name.trim(),
          category,
          campusLocationId,
          eventDate,
          publicDescription: publicDescription.trim(),
        });
        if (possible.length > 0) {
          setDuplicates(possible);
          return;
        }
      } catch {
        // Proceed to server submission where duplicate detection also executes authoritatively.
      }
    }

    await executeSubmit();
  }

  const isLost = kind === 'lost';

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2457D6]">
          MMMUT Gorakhpur · LostLink Report
        </p>
        <h1 className="mt-1 text-3xl font-bold text-[#0B1730]">
          {editItemId
            ? `Edit ${isLost ? 'Lost' : 'Found'} Item Report`
            : `Report a ${isLost ? 'Lost' : 'Found'} Item`}
        </h1>
        <p className="mt-1 text-sm text-[#0B1730]/70">
          Public listings never expose private identifying marks, contact info, or exact sensitive locations.
        </p>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
          <p className="font-semibold">{error}</p>
          {Object.entries(fieldErrors).length > 0 && (
            <ul className="mt-2 list-inside list-disc text-xs">
              {Object.entries(fieldErrors).map(([field, messages]) => (
                <li key={field}>
                  <span className="font-mono font-semibold">{field}</span>: {messages.join(', ')}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#35C3E8]/50 bg-[#35C3E8]/10 p-3 text-xs text-[#0B1730]">
          {notice}
        </div>
      )}

      <form
        onSubmit={(e) => void handleFormSubmit(e)}
        className="space-y-5 rounded-2xl border border-[#0B1730]/15 bg-[#F7F5EF] p-6 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="report-name" className="block text-xs font-semibold text-[#0B1730]">
              Item name *
            </label>
            <input
              id="report-name"
              name="name"
              type="text"
              required
              minLength={3}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isLost ? 'e.g., Black Casio Scientific Calculator' : 'e.g., Blue Backpack'}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>

          <div>
            <label htmlFor="report-category" className="block text-xs font-semibold text-[#0B1730]">
              Category *
            </label>
            <select
              id="report-category"
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="report-description" className="block text-xs font-semibold text-[#0B1730]">
            Public description * (no phone numbers, emails, or roll numbers)
          </label>
          <textarea
            id="report-description"
            name="publicDescription"
            required
            minLength={10}
            maxLength={1000}
            rows={3}
            value={publicDescription}
            onChange={(e) => setPublicDescription(e.target.value)}
            placeholder="General appearance, condition, where around the campus zone…"
            className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
          />
          {piiWarnings.length > 0 && (
            <ul role="alert" className="mt-1.5 space-y-0.5 text-xs text-amber-800">
              {piiWarnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="report-location" className="block text-xs font-semibold text-[#0B1730]">
              {isLost ? 'Last seen zone *' : 'Found zone *'}
            </label>
            <select
              id="report-location"
              name="campusLocationId"
              value={campusLocationId}
              onChange={(e) => setCampusLocationId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-date" className="block text-xs font-semibold text-[#0B1730]">
              Date *
            </label>
            <input
              id="report-date"
              name="eventDate"
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>

          <div>
            <label htmlFor="report-time" className="block text-xs font-semibold text-[#0B1730]">
              Approximate time (stored privately)
            </label>
            <input
              id="report-time"
              name="eventTimeExact"
              type="time"
              value={eventTimeExact}
              onChange={(e) => setEventTimeExact(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="report-color" className="block text-xs font-semibold text-[#0B1730]">
              Color
            </label>
            <input
              id="report-color"
              name="color"
              type="text"
              maxLength={50}
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>
          <div>
            <label htmlFor="report-brand" className="block text-xs font-semibold text-[#0B1730]">
              Brand
            </label>
            <input
              id="report-brand"
              name="brand"
              type="text"
              maxLength={50}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>
          <div>
            <label htmlFor="report-material" className="block text-xs font-semibold text-[#0B1730]">
              Material
            </label>
            <input
              id="report-material"
              name="material"
              type="text"
              maxLength={50}
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>
        </div>

        <PhotoUploader files={selectedFiles} onChange={setSelectedFiles} />

        <div className="space-y-4 rounded-xl border border-[#2457D6]/30 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[#2457D6]">
            Private Section (Never Shown Publicly)
          </p>

          <div>
            <label htmlFor="report-identifying" className="block text-xs font-semibold text-[#0B1730]">
              Private identifying details * (serial number, hidden mark, contents)
            </label>
            <textarea
              id="report-identifying"
              name="identifyingDetails"
              required
              minLength={5}
              maxLength={1000}
              rows={2}
              value={identifyingDetails}
              onChange={(e) => setIdentifyingDetails(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 px-3 py-2 text-sm text-[#0B1730]"
            />
          </div>

          {!isLost && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="report-custody" className="block text-xs font-semibold text-[#0B1730]">
                  Current custody status *
                </label>
                <select
                  id="report-custody"
                  name="custodyType"
                  value={custodyType}
                  onChange={(e) => setCustodyType(e.target.value as CustodyType)}
                  className="mt-1 w-full rounded-lg border border-[#0B1730]/20 bg-white px-3 py-2 text-sm text-[#0B1730]"
                >
                  {CUSTODY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {CUSTODY_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="report-custody-note" className="block text-xs font-semibold text-[#0B1730]">
                  Internal custody note
                </label>
                <input
                  id="report-custody-note"
                  name="custodyLocationNote"
                  type="text"
                  maxLength={300}
                  value={custodyLocationNote}
                  onChange={(e) => setCustodyLocationNote(e.target.value)}
                  placeholder="e.g., Deposited at Security Guard Desk"
                  className="mt-1 w-full rounded-lg border border-[#0B1730]/20 px-3 py-2 text-sm text-[#0B1730]"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="report-prompts" className="block text-xs font-semibold text-[#0B1730]">
              Ownership verification questions (one per line, up to 5)
            </label>
            <textarea
              id="report-prompts"
              name="verificationPrompts"
              rows={3}
              value={verificationPromptText}
              onChange={(e) => setVerificationPromptText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#0B1730]/20 px-3 py-2 text-xs text-[#0B1730]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1730]">
              <input
                type="checkbox"
                checked={isHighValue}
                onChange={(e) => setIsHighValue(e.target.checked)}
                className="h-4 w-4 rounded border-[#0B1730]/30"
              />
              High-value item (stricter fuzz radius &amp; claim review)
            </label>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="report-contact" className="font-semibold text-[#0B1730]">
                Contact preference:
              </label>
              <select
                id="report-contact"
                value={contactPreference}
                onChange={(e) => setContactPreference(e.target.value as ContactPreference)}
                className="rounded-lg border border-[#0B1730]/20 bg-white px-2.5 py-1 text-xs text-[#0B1730]"
              >
                <option value="in_app">In-app only</option>
                <option value="email">Email (post-approval)</option>
                <option value="phone">Phone (post-approval)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#0B1730] px-6 py-2.5 text-sm font-semibold text-[#F7F5EF] transition hover:bg-[#2457D6] disabled:opacity-60"
          >
            {submitting
              ? 'Submitting…'
              : editItemId
                ? 'Save Changes'
                : `Submit ${isLost ? 'Lost' : 'Found'} Report`}
          </button>
        </div>
      </form>

      {duplicates && (
        <DuplicateModal
          candidates={duplicates}
          onCancel={() => setDuplicates(null)}
          onProceedAnyway={() => {
            setDuplicates(null);
            void executeSubmit();
          }}
        />
      )}
    </div>
  );
}
