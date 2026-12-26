import {
  ALLOWED_CLAIM_EVIDENCE_EXTS,
  ALLOWED_CLAIM_EVIDENCE_MIMES,
  ALLOWED_ITEM_IMAGE_EXTS,
  ALLOWED_ITEM_IMAGE_MIMES,
  MAX_UPLOAD_BYTES,
} from './constants';

export type UploadPurpose = 'item_photo' | 'claim_evidence';

export interface UploadValidationResult {
  valid: boolean;
  error?: string;
}

const UUID_FILENAME_REGEX = /^[a-f0-9-]{8,64}\.(jpg|jpeg|png|webp|pdf)$/i;
const PUBLIC_ITEM_PATH_REGEX = /^\/?public\/items\/[a-zA-Z0-9_-]{3,80}\/[a-f0-9-]{8,64}\.(jpg|jpeg|png|webp)$/i;
const PRIVATE_CLAIM_PATH_REGEX = /^\/?private\/claims\/[a-zA-Z0-9_-]{3,80}\/[a-f0-9-]{8,64}\.(jpg|jpeg|png|webp|pdf)$/i;

function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

function extensionMatchesMime(ext: string, mime: string): boolean {
  if (mime === 'image/jpeg') return ext === 'jpg' || ext === 'jpeg';
  if (mime === 'image/png') return ext === 'png';
  if (mime === 'image/webp') return ext === 'webp';
  if (mime === 'application/pdf') return ext === 'pdf';
  return false;
}

/** Validates file metadata (size, MIME allow-list, extension consistency, blocks SVG/HTML). */
export function validateUploadMetadata(
  file: { name: string; type: string; size: number },
  purpose: UploadPurpose,
): UploadValidationResult {
  if (!file.name || file.name.trim().length === 0) {
    return { valid: false, error: 'File name is missing.' };
  }
  if (file.name.includes('..') || file.name.includes('/') || file.name.includes('\\')) {
    return { valid: false, error: 'Invalid file name characters.' };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { valid: false, error: 'File is empty.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'File exceeds the 5 MB upload limit.' };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime === 'image/svg+xml' || normalizedMime === 'text/html') {
    return { valid: false, error: 'SVG and HTML uploads are prohibited for security reasons.' };
  }

  const allowedMimes: readonly string[] =
    purpose === 'item_photo' ? ALLOWED_ITEM_IMAGE_MIMES : ALLOWED_CLAIM_EVIDENCE_MIMES;
  const allowedExts: readonly string[] =
    purpose === 'item_photo' ? ALLOWED_ITEM_IMAGE_EXTS : ALLOWED_CLAIM_EVIDENCE_EXTS;

  if (!allowedMimes.includes(normalizedMime)) {
    return {
      valid: false,
      error:
        purpose === 'item_photo'
          ? 'Only JPEG, PNG, and WebP images are allowed for item photos.'
          : 'Only JPEG, PNG, WebP images, and PDF files are allowed for claim evidence.',
    };
  }

  const ext = getFileExtension(file.name);
  if (!allowedExts.includes(ext)) {
    return { valid: false, error: `File extension ".${ext || 'unknown'}" is not allowed.` };
  }
  if (!extensionMatchesMime(ext, normalizedMime)) {
    return { valid: false, error: 'File extension does not match the declared content type.' };
  }

  return { valid: true };
}

/** Detects file MIME type from leading magic bytes (JPEG, PNG, WebP, PDF). */
export function detectFileMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'image/webp';
  }
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  ) {
    return 'application/pdf';
  }
  return null;
}

/** Verifies magic bytes match the declared MIME type and allowed purpose. */
export function validateMagicBytes(
  bytes: Uint8Array,
  declaredMime: string,
  purpose: UploadPurpose,
): UploadValidationResult {
  const detected = detectFileMimeFromMagicBytes(bytes);
  if (!detected) {
    return { valid: false, error: 'Unrecognized or corrupted file signature.' };
  }
  const normalizedDeclared = declaredMime.trim().toLowerCase();
  if (detected !== normalizedDeclared) {
    return { valid: false, error: 'File contents do not match the declared file type.' };
  }
  const allowedMimes: readonly string[] =
    purpose === 'item_photo' ? ALLOWED_ITEM_IMAGE_MIMES : ALLOWED_CLAIM_EVIDENCE_MIMES;
  if (!allowedMimes.includes(detected)) {
    return { valid: false, error: 'Detected file type is not permitted for this upload.' };
  }
  return { valid: true };
}

/** Validates Storage paths against `docs/DATABASE_SCHEMA.md` §3 layout. */
export function isValidStoragePath(path: string, purpose: UploadPurpose): boolean {
  if (!path || path.includes('..') || path.includes('\\')) return false;
  const trimmed = path.trim();
  const baseName = trimmed.split('/').pop() ?? '';
  if (!UUID_FILENAME_REGEX.test(baseName)) return false;
  if (purpose === 'item_photo') {
    return PUBLIC_ITEM_PATH_REGEX.test(trimmed);
  }
  return PRIVATE_CLAIM_PATH_REGEX.test(trimmed);
}
