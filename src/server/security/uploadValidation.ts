import crypto from 'node:crypto';
import {
  ALLOWED_EVIDENCE_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_UPLOAD_BYTES,
} from '@/config/constants';
import { AppError } from './errors';

export type UploadPurpose = 'item_photo' | 'claim_evidence' | 'registration_id';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export function validateUploadMetadata(input: {
  purpose: UploadPurpose;
  contentType: string;
  sizeBytes: number;
}): { extension: string; sanitizedMime: string } {
  if (input.sizeBytes <= 0 || input.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new AppError(
      'UPLOAD_INVALID',
      `File size must be between 1 byte and ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`
    );
  }

  const mime = input.contentType.trim().toLowerCase();
  if (mime.includes('svg') || mime.includes('html') || mime.includes('javascript')) {
    throw new AppError('UPLOAD_INVALID', 'SVG, HTML, and script files are not allowed.');
  }

  const allowList: readonly string[] =
    input.purpose === 'item_photo'
      ? ALLOWED_IMAGE_MIME_TYPES
      : ALLOWED_EVIDENCE_MIME_TYPES;

  if (!allowList.includes(mime)) {
    throw new AppError(
      'UPLOAD_INVALID',
      `Unsupported file type (${mime}). Allowed: ${allowList.join(', ')}.`
    );
  }

  const extension = EXTENSION_BY_MIME[mime];
  if (!extension) {
    throw new AppError('UPLOAD_INVALID', 'Unable to determine safe file extension.');
  }

  return { extension, sanitizedMime: mime };
}

export function buildSafeStoragePath(params: {
  purpose: UploadPurpose;
  entityId: string;
  extension: string;
}): string {
  const safeEntity = params.entityId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeEntity) {
    throw new AppError('BAD_REQUEST', 'Invalid upload target identifier.');
  }
  const uuid = crypto.randomUUID();
  switch (params.purpose) {
    case 'item_photo':
      return `public/items/${safeEntity}/${uuid}.${params.extension}`;
    case 'claim_evidence':
      return `private/claims/${safeEntity}/${uuid}.${params.extension}`;
    case 'registration_id':
      return `private/registrations/${safeEntity}/${uuid}.${params.extension}`;
  }
}

/**
 * Inspects file magic bytes to defeat MIME-type spoofing.
 */
export function detectMagicMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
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
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  return null;
}

export function verifyUploadPathMatchesPurpose(
  storagePath: string,
  purpose: UploadPurpose
): boolean {
  const patterns: Record<UploadPurpose, RegExp> = {
    item_photo: /^public\/items\/[a-zA-Z0-9_-]{1,64}\/[a-f0-9-]{16,64}\.(jpg|jpeg|png|webp)$/,
    claim_evidence: /^private\/claims\/[a-zA-Z0-9_-]{1,64}\/[a-f0-9-]{16,64}\.(jpg|jpeg|png|webp|pdf)$/,
    registration_id: /^private\/registrations\/[a-zA-Z0-9_-]{1,64}\/[a-f0-9-]{16,64}\.(jpg|jpeg|png|pdf)$/,
  };
  return patterns[purpose].test(storagePath);
}
