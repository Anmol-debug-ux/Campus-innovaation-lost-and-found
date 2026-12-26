import {
  ITEM_CATEGORIES,
  type AbuseReason,
  type AbuseTargetType,
  type ContactPreference,
  type CreateAbuseReportInput,
  type CreateClaimInput,
  type CreateItemInput,
  type CustodyType,
  type GeoPointDTO,
  type HandoverConfirmationInput,
  type ItemCategory,
  type ItemFilterParams,
  type ItemKind,
  type ItemPhoto,
  type ItemStatus,
  type OwnershipAnswer,
  type UpdateItemInput,
} from '@/types';
import {
  ABUSE_REASONS,
  CUSTODY_TYPES,
  DEFAULT_PAGE_LIMIT,
  MAX_CLAIM_EVIDENCE,
  MAX_ITEM_PHOTOS,
  MAX_PAGE_LIMIT,
} from './constants';
import { isValidGeoPoint } from './campus';
import { isValidStoragePath } from './uploads';

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; details: Record<string, string[]> };

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EXACT_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const CONTACT_PREFS: readonly ContactPreference[] = ['in_app', 'email', 'phone'] as const;
const ABUSE_TARGETS: readonly AbuseTargetType[] = ['item', 'claim', 'user', 'message'] as const;
const ALL_ITEM_STATUSES: readonly ItemStatus[] = [
  'pending_review',
  'approved',
  'matched',
  'claim_pending',
  'handover_pending',
  'claimed',
  'returned',
  'rejected',
  'flagged',
  'archived',
] as const;

function addError(errors: Record<string, string[]>, field: string, message: string): void {
  if (!errors[field]) errors[field] = [];
  errors[field].push(message);
}

function asRecord(input: unknown): Record<string, unknown> | null {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : null;
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

function validatePhoto(raw: unknown, field: string, errors: Record<string, string[]>): ItemPhoto | null {
  const obj = asRecord(raw);
  if (!obj) {
    addError(errors, field, 'Photo entry must be an object.');
    return null;
  }
  const url = typeof obj.url === 'string' ? obj.url.trim() : '';
  const storagePath = typeof obj.storagePath === 'string' ? obj.storagePath.trim() : '';
  const alt = typeof obj.alt === 'string' ? obj.alt.trim() : '';

  const safeUrl =
    url.startsWith('https://') || url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1');
  if (!safeUrl) {
    addError(errors, field, 'Photo URL must use https:// (or localhost in development).');
  }
  if (!isValidStoragePath(storagePath, 'item_photo')) {
    addError(errors, field, 'Photo storagePath must match /public/items/{itemId}/{uuid}.{jpg|png|webp}.');
  }
  if (alt.length === 0 || alt.length > 160) {
    addError(errors, field, 'Photo alt text must be between 1 and 160 characters.');
  }

  const width =
    typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width > 0
      ? Math.round(obj.width)
      : undefined;
  const height =
    typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height > 0
      ? Math.round(obj.height)
      : undefined;

  if (!safeUrl || !isValidStoragePath(storagePath, 'item_photo') || alt.length === 0 || alt.length > 160) {
    return null;
  }
  return { url, storagePath, alt, ...(width ? { width } : {}), ...(height ? { height } : {}) };
}

function validateGeo(raw: unknown, field: string, errors: Record<string, string[]>): GeoPointDTO | null {
  if (raw === null || raw === undefined) return null;
  const obj = asRecord(raw);
  if (!obj || typeof obj.lat !== 'number' || typeof obj.lng !== 'number') {
    addError(errors, field, 'Coordinates must have numeric lat and lng.');
    return null;
  }
  const point = { lat: obj.lat, lng: obj.lng };
  if (!isValidGeoPoint(point)) {
    addError(errors, field, 'Coordinates are out of valid latitude/longitude bounds.');
    return null;
  }
  return point;
}

export function validateCreateItemInput(raw: unknown): ValidationResult<CreateItemInput> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  if (!obj) return { ok: false, details: { body: ['Request body must be a JSON object.'] } };

  const kind = obj.kind;
  if (kind !== 'lost' && kind !== 'found') {
    addError(errors, 'kind', 'Report kind must be "lost" or "found".');
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (name.length < 3 || name.length > 100) {
    addError(errors, 'name', 'Item name must be between 3 and 100 characters.');
  }

  const category = obj.category;
  if (typeof category !== 'string' || !ITEM_CATEGORIES.includes(category as ItemCategory)) {
    addError(errors, 'category', `Category must be one of: ${ITEM_CATEGORIES.join(', ')}.`);
  }

  const publicDescription = typeof obj.publicDescription === 'string' ? obj.publicDescription.trim() : '';
  if (publicDescription.length < 10 || publicDescription.length > 1000) {
    addError(errors, 'publicDescription', 'Public description must be between 10 and 1000 characters.');
  }

  const campusLocationId = typeof obj.campusLocationId === 'string' ? obj.campusLocationId.trim() : '';
  if (campusLocationId.length < 2 || campusLocationId.length > 80) {
    addError(errors, 'campusLocationId', 'Select a valid campus location.');
  }

  const eventDate = typeof obj.eventDate === 'string' ? obj.eventDate.trim() : '';
  if (!isValidIsoDate(eventDate)) {
    addError(errors, 'eventDate', 'Date must be a valid YYYY-MM-DD value.');
  }

  let eventTimeExact: string | null = null;
  if (obj.eventTimeExact !== undefined && obj.eventTimeExact !== null && obj.eventTimeExact !== '') {
    if (typeof obj.eventTimeExact !== 'string' || !EXACT_TIME_REGEX.test(obj.eventTimeExact.trim())) {
      addError(errors, 'eventTimeExact', 'Exact time must use 24-hour HH:mm format.');
    } else {
      eventTimeExact = obj.eventTimeExact.trim();
    }
  }

  const identifyingDetails =
    typeof obj.identifyingDetails === 'string' ? obj.identifyingDetails.trim() : '';
  if (identifyingDetails.length < 5 || identifyingDetails.length > 1000) {
    addError(
      errors,
      'identifyingDetails',
      'Private identifying details must be between 5 and 1000 characters.',
    );
  }

  const photos: ItemPhoto[] = [];
  if (obj.photos !== undefined) {
    if (!Array.isArray(obj.photos)) {
      addError(errors, 'photos', 'Photos must be an array.');
    } else if (obj.photos.length > MAX_ITEM_PHOTOS) {
      addError(errors, 'photos', `A maximum of ${MAX_ITEM_PHOTOS} photos is allowed.`);
    } else {
      obj.photos.forEach((p, idx) => {
        const parsed = validatePhoto(p, `photos[${idx}]`, errors);
        if (parsed) photos.push(parsed);
      });
    }
  }

  const exactGeo = validateGeo(obj.exactGeo, 'exactGeo', errors);

  const attrsObj = obj.attributes !== undefined ? asRecord(obj.attributes) : null;
  const attributes: { color?: string; brand?: string; material?: string } = {};
  if (obj.attributes !== undefined && !attrsObj) {
    addError(errors, 'attributes', 'Attributes must be an object.');
  } else if (attrsObj) {
    for (const key of ['color', 'brand', 'material'] as const) {
      const val = attrsObj[key];
      if (val !== undefined && val !== '') {
        if (typeof val !== 'string' || val.trim().length > 50) {
          addError(errors, `attributes.${key}`, `${key} must be a string up to 50 characters.`);
        } else {
          attributes[key] = val.trim();
        }
      }
    }
  }

  const verificationPrompts: string[] = [];
  if (obj.verificationPrompts !== undefined) {
    if (!Array.isArray(obj.verificationPrompts) || obj.verificationPrompts.length > 5) {
      addError(errors, 'verificationPrompts', 'Provide up to 5 ownership verification questions.');
    } else {
      for (const prompt of obj.verificationPrompts) {
        if (typeof prompt === 'string' && prompt.trim().length >= 5 && prompt.trim().length <= 200) {
          verificationPrompts.push(prompt.trim());
        } else {
          addError(errors, 'verificationPrompts', 'Each question must be 5–200 characters.');
          break;
        }
      }
    }
  }

  let custodyType: CustodyType | null = null;
  if (obj.custodyType !== undefined && obj.custodyType !== null && obj.custodyType !== '') {
    if (typeof obj.custodyType !== 'string' || !CUSTODY_TYPES.includes(obj.custodyType as CustodyType)) {
      addError(errors, 'custodyType', `Custody type must be one of: ${CUSTODY_TYPES.join(', ')}.`);
    } else {
      custodyType = obj.custodyType as CustodyType;
    }
  }
  if (kind === 'found' && !custodyType) {
    addError(errors, 'custodyType', 'Custody status is required for found item reports.');
  }

  const custodyLocationNote =
    typeof obj.custodyLocationNote === 'string' && obj.custodyLocationNote.trim().length > 0
      ? obj.custodyLocationNote.trim()
      : null;
  if (custodyLocationNote && custodyLocationNote.length > 300) {
    addError(errors, 'custodyLocationNote', 'Custody note must be 300 characters or fewer.');
  }

  let contactPreference: ContactPreference = 'in_app';
  if (obj.contactPreference !== undefined) {
    if (
      typeof obj.contactPreference !== 'string' ||
      !CONTACT_PREFS.includes(obj.contactPreference as ContactPreference)
    ) {
      addError(errors, 'contactPreference', 'Contact preference must be in_app, email, or phone.');
    } else {
      contactPreference = obj.contactPreference as ContactPreference;
    }
  }

  const isHighValue = Boolean(obj.isHighValue);

  if (Object.keys(errors).length > 0) {
    return { ok: false, details: errors };
  }

  return {
    ok: true,
    value: {
      kind: kind as ItemKind,
      name,
      category: category as ItemCategory,
      publicDescription,
      photos,
      campusLocationId,
      exactGeo,
      eventDate,
      eventTimeExact,
      attributes,
      isHighValue,
      identifyingDetails,
      verificationPrompts,
      custodyType,
      custodyLocationNote,
      contactPreference,
    },
  };
}

export function validateUpdateItemInput(raw: unknown): ValidationResult<UpdateItemInput> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  if (!obj) return { ok: false, details: { body: ['Request body must be a JSON object.'] } };

  const patch: UpdateItemInput = {};

  if (obj.name !== undefined) {
    if (typeof obj.name !== 'string' || obj.name.trim().length < 3 || obj.name.trim().length > 100) {
      addError(errors, 'name', 'Item name must be between 3 and 100 characters.');
    } else {
      patch.name = obj.name.trim();
    }
  }

  if (obj.category !== undefined) {
    if (typeof obj.category !== 'string' || !ITEM_CATEGORIES.includes(obj.category as ItemCategory)) {
      addError(errors, 'category', `Category must be one of: ${ITEM_CATEGORIES.join(', ')}.`);
    } else {
      patch.category = obj.category as ItemCategory;
    }
  }

  if (obj.publicDescription !== undefined) {
    if (
      typeof obj.publicDescription !== 'string' ||
      obj.publicDescription.trim().length < 10 ||
      obj.publicDescription.trim().length > 1000
    ) {
      addError(errors, 'publicDescription', 'Public description must be 10–1000 characters.');
    } else {
      patch.publicDescription = obj.publicDescription.trim();
    }
  }

  if (obj.photos !== undefined) {
    if (!Array.isArray(obj.photos) || obj.photos.length > MAX_ITEM_PHOTOS) {
      addError(errors, 'photos', `Photos must be an array with at most ${MAX_ITEM_PHOTOS} items.`);
    } else {
      const photos: ItemPhoto[] = [];
      obj.photos.forEach((p, idx) => {
        const parsed = validatePhoto(p, `photos[${idx}]`, errors);
        if (parsed) photos.push(parsed);
      });
      patch.photos = photos;
    }
  }

  if (obj.campusLocationId !== undefined) {
    if (
      typeof obj.campusLocationId !== 'string' ||
      obj.campusLocationId.trim().length < 2 ||
      obj.campusLocationId.trim().length > 80
    ) {
      addError(errors, 'campusLocationId', 'Invalid campus location.');
    } else {
      patch.campusLocationId = obj.campusLocationId.trim();
    }
  }

  if (obj.eventDate !== undefined) {
    if (typeof obj.eventDate !== 'string' || !isValidIsoDate(obj.eventDate.trim())) {
      addError(errors, 'eventDate', 'Date must be a valid YYYY-MM-DD value.');
    } else {
      patch.eventDate = obj.eventDate.trim();
    }
  }

  if (obj.attributes !== undefined) {
    const attrsObj = asRecord(obj.attributes);
    if (!attrsObj) {
      addError(errors, 'attributes', 'Attributes must be an object.');
    } else {
      const attributes: { color?: string; brand?: string; material?: string } = {};
      for (const key of ['color', 'brand', 'material'] as const) {
        const val = attrsObj[key];
        if (val !== undefined && val !== '') {
          if (typeof val !== 'string' || val.trim().length > 50) {
            addError(errors, `attributes.${key}`, `${key} must be a string up to 50 characters.`);
          } else {
            attributes[key] = val.trim();
          }
        }
      }
      patch.attributes = attributes;
    }
  }

  if (obj.identifyingDetails !== undefined) {
    if (
      typeof obj.identifyingDetails !== 'string' ||
      obj.identifyingDetails.trim().length < 5 ||
      obj.identifyingDetails.trim().length > 1000
    ) {
      addError(errors, 'identifyingDetails', 'Identifying details must be 5–1000 characters.');
    } else {
      patch.identifyingDetails = obj.identifyingDetails.trim();
    }
  }

  if (obj.verificationPrompts !== undefined) {
    if (!Array.isArray(obj.verificationPrompts) || obj.verificationPrompts.length > 5) {
      addError(errors, 'verificationPrompts', 'Provide up to 5 verification questions.');
    } else {
      const prompts: string[] = [];
      for (const p of obj.verificationPrompts) {
        if (typeof p === 'string' && p.trim().length >= 5 && p.trim().length <= 200) {
          prompts.push(p.trim());
        } else {
          addError(errors, 'verificationPrompts', 'Each question must be 5–200 characters.');
          break;
        }
      }
      patch.verificationPrompts = prompts;
    }
  }

  if (obj.custodyType !== undefined) {
    if (obj.custodyType === null || obj.custodyType === '') {
      patch.custodyType = null;
    } else if (
      typeof obj.custodyType !== 'string' ||
      !CUSTODY_TYPES.includes(obj.custodyType as CustodyType)
    ) {
      addError(errors, 'custodyType', 'Invalid custody type.');
    } else {
      patch.custodyType = obj.custodyType as CustodyType;
    }
  }

  if (obj.custodyLocationNote !== undefined) {
    if (obj.custodyLocationNote === null || obj.custodyLocationNote === '') {
      patch.custodyLocationNote = null;
    } else if (typeof obj.custodyLocationNote !== 'string' || obj.custodyLocationNote.trim().length > 300) {
      addError(errors, 'custodyLocationNote', 'Custody note must be 300 characters or fewer.');
    } else {
      patch.custodyLocationNote = obj.custodyLocationNote.trim();
    }
  }

  if (Object.keys(patch).length === 0 && Object.keys(errors).length === 0) {
    addError(errors, 'body', 'Provide at least one editable field to update.');
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, details: errors };
  }
  return { ok: true, value: patch };
}

export function validateItemFilterParams(searchParams: URLSearchParams): ValidationResult<ItemFilterParams> {
  const errors: Record<string, string[]> = {};
  const filters: ItemFilterParams = {};

  const q = searchParams.get('q')?.trim();
  if (q) {
    if (q.length > 100) addError(errors, 'q', 'Search query must be 100 characters or fewer.');
    else filters.q = q;
  }

  const kind = searchParams.get('kind')?.trim();
  if (kind) {
    if (kind !== 'lost' && kind !== 'found') addError(errors, 'kind', 'kind must be lost or found.');
    else filters.kind = kind;
  }

  const category = searchParams.get('category')?.trim();
  if (category) {
    if (!ITEM_CATEGORIES.includes(category as ItemCategory)) addError(errors, 'category', 'Invalid category.');
    else filters.category = category as ItemCategory;
  }

  const locationId = searchParams.get('locationId')?.trim();
  if (locationId) {
    if (locationId.length > 80) addError(errors, 'locationId', 'Invalid locationId.');
    else filters.locationId = locationId;
  }

  const status = searchParams.get('status')?.trim();
  if (status) {
    if (!ALL_ITEM_STATUSES.includes(status as ItemStatus)) addError(errors, 'status', 'Invalid status.');
    else filters.status = status as ItemStatus;
  }

  const from = searchParams.get('from')?.trim();
  if (from) {
    if (!isValidIsoDate(from)) addError(errors, 'from', 'from must be YYYY-MM-DD.');
    else filters.from = from;
  }

  const to = searchParams.get('to')?.trim();
  if (to) {
    if (!isValidIsoDate(to)) addError(errors, 'to', 'to must be YYYY-MM-DD.');
    else filters.to = to;
  }

  if (filters.from && filters.to && filters.from > filters.to) {
    addError(errors, 'to', 'End date must not be earlier than start date.');
  }

  const sort = searchParams.get('sort')?.trim();
  if (sort) {
    if (sort !== 'newest' && sort !== 'oldest') addError(errors, 'sort', 'sort must be newest or oldest.');
    else filters.sort = sort;
  } else {
    filters.sort = 'newest';
  }

  const cursor = searchParams.get('cursor')?.trim();
  if (cursor) {
    if (cursor.length > 120) addError(errors, 'cursor', 'Invalid pagination cursor.');
    else filters.cursor = cursor;
  }

  const rawLimit = searchParams.get('limit');
  if (rawLimit !== null && rawLimit !== '') {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_PAGE_LIMIT) {
      addError(errors, 'limit', `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}.`);
    } else {
      filters.limit = parsed;
    }
  } else {
    filters.limit = DEFAULT_PAGE_LIMIT;
  }

  if (Object.keys(errors).length > 0) return { ok: false, details: errors };
  return { ok: true, value: filters };
}

export interface DuplicateCheckInput {
  kind: ItemKind;
  name: string;
  category: ItemCategory;
  campusLocationId: string;
  eventDate: string;
  publicDescription?: string;
  excludeItemId?: string;
}

export function validateDuplicateCheckInput(raw: unknown): ValidationResult<DuplicateCheckInput> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  if (!obj) return { ok: false, details: { body: ['Request body must be a JSON object.'] } };

  const kind = obj.kind;
  if (kind !== 'lost' && kind !== 'found') addError(errors, 'kind', 'kind must be lost or found.');

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (name.length < 2 || name.length > 100) addError(errors, 'name', 'name must be 2–100 characters.');

  const category = obj.category;
  if (typeof category !== 'string' || !ITEM_CATEGORIES.includes(category as ItemCategory)) {
    addError(errors, 'category', 'Invalid category.');
  }

  const campusLocationId = typeof obj.campusLocationId === 'string' ? obj.campusLocationId.trim() : '';
  if (campusLocationId.length < 2 || campusLocationId.length > 80) {
    addError(errors, 'campusLocationId', 'Invalid campusLocationId.');
  }

  const eventDate = typeof obj.eventDate === 'string' ? obj.eventDate.trim() : '';
  if (!isValidIsoDate(eventDate)) addError(errors, 'eventDate', 'eventDate must be YYYY-MM-DD.');

  const publicDescription =
    typeof obj.publicDescription === 'string' ? obj.publicDescription.trim().slice(0, 1000) : undefined;
  const excludeItemId =
    typeof obj.excludeItemId === 'string' && obj.excludeItemId.trim().length > 0
      ? obj.excludeItemId.trim()
      : undefined;

  if (Object.keys(errors).length > 0) return { ok: false, details: errors };
  return {
    ok: true,
    value: {
      kind: kind as ItemKind,
      name,
      category: category as ItemCategory,
      campusLocationId,
      eventDate,
      publicDescription,
      excludeItemId,
    },
  };
}

export function validateCreateClaimInput(raw: unknown): ValidationResult<CreateClaimInput> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  if (!obj) return { ok: false, details: { body: ['Request body must be a JSON object.'] } };

  const itemId = typeof obj.itemId === 'string' ? obj.itemId.trim() : '';
  if (itemId.length < 2 || itemId.length > 100) addError(errors, 'itemId', 'Valid itemId is required.');

  const relatedLostItemId =
    typeof obj.relatedLostItemId === 'string' && obj.relatedLostItemId.trim().length > 0
      ? obj.relatedLostItemId.trim()
      : null;

  const answers: OwnershipAnswer[] = [];
  if (!Array.isArray(obj.answers) || obj.answers.length === 0 || obj.answers.length > 6) {
    addError(errors, 'answers', 'Provide between 1 and 6 ownership verification answers.');
  } else {
    obj.answers.forEach((entry, idx) => {
      const aObj = asRecord(entry);
      const prompt = typeof aObj?.prompt === 'string' ? aObj.prompt.trim() : '';
      const answer = typeof aObj?.answer === 'string' ? aObj.answer.trim() : '';
      if (prompt.length < 3 || prompt.length > 200) {
        addError(errors, `answers[${idx}].prompt`, 'Prompt must be 3–200 characters.');
      }
      if (answer.length < 2 || answer.length > 500) {
        addError(errors, `answers[${idx}].answer`, 'Answer must be 2–500 characters.');
      }
      if (prompt && answer) answers.push({ prompt, answer });
    });
  }

  const evidencePaths: string[] = [];
  if (obj.evidencePaths !== undefined) {
    if (!Array.isArray(obj.evidencePaths) || obj.evidencePaths.length > MAX_CLAIM_EVIDENCE) {
      addError(errors, 'evidencePaths', `Up to ${MAX_CLAIM_EVIDENCE} evidence files allowed.`);
    } else {
      obj.evidencePaths.forEach((p, idx) => {
        if (typeof p !== 'string' || !isValidStoragePath(p, 'claim_evidence')) {
          addError(
            errors,
            `evidencePaths[${idx}]`,
            'Evidence path must match /private/claims/{claimId}/{uuid}.{jpg|png|webp|pdf}.',
          );
        } else {
          evidencePaths.push(p.trim());
        }
      });
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, details: errors };
  return {
    ok: true,
    value: {
      itemId,
      relatedLostItemId,
      answers,
      evidencePaths,
    },
  };
}

export function validateClaimMessageBody(raw: unknown): ValidationResult<{ body: string }> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  const body = typeof obj?.body === 'string' ? obj.body.trim() : '';
  if (body.length < 1 || body.length > 1000) {
    addError(errors, 'body', 'Message body must be between 1 and 1000 characters.');
  }
  if (Object.keys(errors).length > 0) return { ok: false, details: errors };
  return { ok: true, value: { body } };
}

export function validateHandoverConfirmation(raw: unknown): ValidationResult<HandoverConfirmationInput> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  if (!obj) return { ok: false, details: { body: ['Request body must be a JSON object.'] } };

  const verificationCode =
    typeof obj.verificationCode === 'string' ? obj.verificationCode.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{4,16}$/.test(verificationCode)) {
    addError(errors, 'verificationCode', 'Verification code must be 4–16 alphanumeric characters.');
  }

  const note = typeof obj.note === 'string' && obj.note.trim().length > 0 ? obj.note.trim() : undefined;
  if (note && note.length > 300) {
    addError(errors, 'note', 'Note must be 300 characters or fewer.');
  }

  if (Object.keys(errors).length > 0) return { ok: false, details: errors };
  return { ok: true, value: { verificationCode, ...(note ? { note } : {}) } };
}

export function validateCreateAbuseReportInput(raw: unknown): ValidationResult<CreateAbuseReportInput> {
  const errors: Record<string, string[]> = {};
  const obj = asRecord(raw);
  if (!obj) return { ok: false, details: { body: ['Request body must be a JSON object.'] } };

  const targetType = obj.targetType;
  if (typeof targetType !== 'string' || !ABUSE_TARGETS.includes(targetType as AbuseTargetType)) {
    addError(errors, 'targetType', 'targetType must be item, claim, user, or message.');
  }

  const targetId = typeof obj.targetId === 'string' ? obj.targetId.trim() : '';
  if (targetId.length < 2 || targetId.length > 100) {
    addError(errors, 'targetId', 'Valid targetId is required.');
  }

  const reason = obj.reason;
  if (typeof reason !== 'string' || !ABUSE_REASONS.includes(reason as AbuseReason)) {
    addError(errors, 'reason', `reason must be one of: ${ABUSE_REASONS.join(', ')}.`);
  }

  const details = typeof obj.details === 'string' ? obj.details.trim() : '';
  if (details.length < 10 || details.length > 1000) {
    addError(errors, 'details', 'Provide 10–1000 characters explaining the report.');
  }

  if (Object.keys(errors).length > 0) return { ok: false, details: errors };
  return {
    ok: true,
    value: {
      targetType: targetType as AbuseTargetType,
      targetId,
      reason: reason as AbuseReason,
      details,
    },
  };
}
