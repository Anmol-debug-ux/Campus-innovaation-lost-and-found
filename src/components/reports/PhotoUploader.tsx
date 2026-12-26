'use client';

import { useEffect, useRef, useState } from 'react';
import { MAX_ITEM_PHOTOS } from '@/lib/workflows/constants';
import { validateMagicBytes, validateUploadMetadata, type UploadPurpose } from '@/lib/workflows/uploads';

export interface SelectedUploadFile {
  id: string;
  file: File;
  previewUrl: string;
}

interface PhotoUploaderProps {
  purpose?: UploadPurpose;
  maxFiles?: number;
  files: SelectedUploadFile[];
  onChange: (next: SelectedUploadFile[]) => void;
}

/**
 * Validated image/evidence picker.
 * - Rejects SVG, HTML, invalid MIME/extensions, mismatched magic bytes, and files > 5 MB.
 * - Revokes every object URL on remove/unmount (fixes FRONTEND_AUDIT.md memory leak).
 */
export function PhotoUploader({
  purpose = 'item_photo',
  maxFiles = MAX_ITEM_PHOTOS,
  files,
  onChange,
}: PhotoUploaderProps) {
  const [error, setError] = useState<string | null>(null);
  const filesRef = useRef<SelectedUploadFile[]>(files);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    return () => {
      for (const entry of filesRef.current) {
        if (entry.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(entry.previewUrl);
        }
      }
    };
  }, []);

  async function handleSelect(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);

    const remaining = maxFiles - files.length;
    if (remaining <= 0) {
      setError(`Maximum of ${maxFiles} file(s) allowed.`);
      return;
    }

    const accepted: SelectedUploadFile[] = [];
    const errors: string[] = [];

    for (const file of Array.from(fileList).slice(0, remaining)) {
      const metaCheck = validateUploadMetadata(
        { name: file.name, type: file.type, size: file.size },
        purpose,
      );
      if (!metaCheck.valid) {
        errors.push(`${file.name}: ${metaCheck.error ?? 'Invalid file.'}`);
        continue;
      }

      const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const magicCheck = validateMagicBytes(header, file.type, purpose);
      if (!magicCheck.valid) {
        errors.push(`${file.name}: ${magicCheck.error ?? 'File signature rejected.'}`);
        continue;
      }

      const previewUrl =
        file.type === 'application/pdf' ? '' : URL.createObjectURL(file);
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        file,
        previewUrl,
      });
    }

    if (errors.length > 0) setError(errors.join(' '));
    if (accepted.length > 0) onChange([...files, ...accepted]);
  }

  function handleRemove(id: string) {
    const target = files.find((f) => f.id === id);
    if (target && target.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(target.previewUrl);
    }
    onChange(files.filter((f) => f.id !== id));
  }

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-[#0B1730]">
        {purpose === 'item_photo'
          ? `Photos (JPEG, PNG, WebP · max 5 MB each · up to ${maxFiles})`
          : `Supporting evidence (JPEG, PNG, WebP, PDF · max 5 MB each · up to ${maxFiles})`}
      </label>

      <input
        type="file"
        multiple
        accept={
          purpose === 'item_photo'
            ? 'image/jpeg,image/png,image/webp'
            : 'image/jpeg,image/png,image/webp,application/pdf'
        }
        onChange={(e) => {
          void handleSelect(e.target.files);
          e.target.value = '';
        }}
        className="block w-full rounded-lg border border-dashed border-[#0B1730]/30 bg-white p-3 text-xs text-[#0B1730] file:mr-3 file:rounded-md file:border-0 file:bg-[#0B1730] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#F7F5EF]"
      />

      <p className="text-[11px] text-[#0B1730]/60">
        Direct Cloud Storage uploads use Developer 1&apos;s{' '}
        <code className="rounded bg-[#0B1730]/5 px-1">/api/uploads/prepare</code> &amp;{' '}
        <code className="rounded bg-[#0B1730]/5 px-1">/api/uploads/finalize</code> endpoints once wired.
      </p>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      )}

      {files.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {files.map((entry) => (
            <li
              key={entry.id}
              className="relative overflow-hidden rounded-xl border border-[#0B1730]/15 bg-white p-2"
            >
              {entry.previewUrl ? (
                <img
                  src={entry.previewUrl}
                  alt={entry.file.name}
                  className="h-24 w-full rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-24 items-center justify-center rounded-lg bg-[#F7F5EF] text-xs font-semibold text-[#0B1730]">
                  PDF Document
                </div>
              )}
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-[#0B1730]">{entry.file.name}</span>
                <button
                  type="button"
                  onClick={() => handleRemove(entry.id)}
                  className="shrink-0 font-semibold text-rose-700 hover:underline"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
