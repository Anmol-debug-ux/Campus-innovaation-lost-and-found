import 'server-only';
import { findDefaultCampusLocation } from '@/config/campus';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { AppError } from '@/server/security/errors';
import { fuzzPublicCoordinates } from '@/server/security/geo';
import { scrubSensitiveText } from '@/server/security/piiScrubber';
import {
  generateReportCode,
  hashVerificationAnswer,
  validateVerificationQA,
} from '@/server/security/verificationAnswer';
import {
  PUBLIC_VISIBLE_STATUSES,
  type CreateItemInput,
  type ItemFilterParams,
  type ItemRepository,
  type PaginatedResult,
  type PrivateItemDetails,
  type PublicItemReport,
  type TimeSlot,
  type UpdateItemInput,
  type UserRole,
} from '@/types';

function toTimeSlot(exact: string | null | undefined): TimeSlot {
  if (!exact) return 'unknown';
  const hour = Number(exact.split(':')[0]);
  if (Number.isNaN(hour)) return 'unknown';
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function buildKeywords(name: string, description: string, category: string): string[] {
  const words = `${name} ${description} ${category}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return Array.from(new Set(words)).slice(0, 30);
}

export function createFirestoreItemRepository(actorRole: UserRole = 'student'): ItemRepository {
  return {
    async listPublic(filters: ItemFilterParams): Promise<PaginatedResult<PublicItemReport>> {
      const db = getAdminDb();
      const limit = Math.min(filters.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
      let q: FirebaseFirestore.Query = db.collection('itemsPublic');

      if (filters.status) {
        q = q.where('status', '==', filters.status);
      } else {
        q = q.where('status', 'in', [...PUBLIC_VISIBLE_STATUSES]);
      }

      if (filters.kind) q = q.where('kind', '==', filters.kind);
      // Apply optional category/location facets safely in memory to avoid missing
      // combinatorial composite indexes across arbitrary filter selections.
      const direction = filters.sort === 'oldest' ? 'asc' : 'desc';
      q = q.orderBy('eventDate', direction);

      if (filters.cursor) {
        const cursorSnap = await db.collection('itemsPublic').doc(filters.cursor).get();
        if (cursorSnap.exists) q = q.startAfter(cursorSnap);
      }

      const fetchCap = filters.category || filters.locationId || filters.from || filters.to || filters.q
        ? Math.min(200, Math.max(limit * 4, 80))
        : limit + 1;
      const snap = await q.limit(fetchCap).get();
      let items = snap.docs.map((d) => d.data() as PublicItemReport);

      if (filters.category) {
        items = items.filter((item) => item.category === filters.category);
      }
      if (filters.locationId) {
        items = items.filter((item) => item.campusLocationId === filters.locationId);
      }
      if (filters.from) {
        items = items.filter((item) => item.eventDate >= filters.from!);
      }
      if (filters.to) {
        items = items.filter((item) => item.eventDate <= filters.to!);
      }
      if (filters.q?.trim()) {
        const needle = filters.q.trim().toLowerCase();
        items = items.filter((item) =>
          `${item.name} ${item.publicDescription} ${item.locationLabel}`
            .toLowerCase()
            .includes(needle)
        );
      }

      const page = items.slice(0, limit);
      const hasMore = items.length > limit;
      return {
        items: page,
        nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
      };
    },

    async getPublicById(itemId: string): Promise<PublicItemReport | null> {
      const snap = await getAdminDb().collection('itemsPublic').doc(itemId).get();
      if (!snap.exists) return null;
      return snap.data() as PublicItemReport;
    },

    async getPrivateById(itemId: string): Promise<PrivateItemDetails | null> {
      const snap = await getAdminDb().collection('itemsPrivate').doc(itemId).get();
      if (!snap.exists) return null;
      return snap.data() as PrivateItemDetails;
    },

    async create(input: CreateItemInput, reporterUid: string): Promise<PublicItemReport> {
      const db = getAdminDb();
      const locSnap = await db.collection('campusLocations').doc(input.campusLocationId).get();
      const campusLocation = locSnap.exists
        ? (locSnap.data() as Parameters<typeof fuzzPublicCoordinates>[0]['location'])
        : findDefaultCampusLocation(input.campusLocationId);

      if (!campusLocation) {
        throw new AppError('VALIDATION_ERROR', 'Invalid campus location selected.');
      }

      const pubRef = db.collection('itemsPublic').doc();
      const privRef = db.collection('itemsPrivate').doc(pubRef.id);
      const now = new Date().toISOString();
      const reportCode = generateReportCode();
      const isHighValue = Boolean(input.isHighValue);
      const cleanDescription = scrubSensitiveText(input.publicDescription).sanitized;
      const approxGeo = fuzzPublicCoordinates({
        itemId: pubRef.id,
        location: campusLocation,
        isHighValue,
      });

      const hasQA = Boolean(input.verificationQuestion && input.verificationAnswer);
      const qaValidated = hasQA
        ? validateVerificationQA(input.verificationQuestion!, input.verificationAnswer!)
        : null;

      const publicDoc: PublicItemReport & { keywords: string[] } = {
        id: pubRef.id,
        reportCode,
        kind: input.kind,
        name: input.name.trim(),
        category: input.category,
        publicDescription: cleanDescription,
        photoUrls: input.photos ?? [],
        campusLocationId: campusLocation.id,
        locationLabel: campusLocation.name,
        approxGeo,
        eventDate: input.eventDate,
        approxTimeSlot: toTimeSlot(input.eventTimeExact),
        attributes: input.attributes ?? {},
        condition: input.condition ?? null,
        keywords: buildKeywords(input.name, cleanDescription, input.category),
        status: 'pending_review',
        isHighValue,
        hasVerificationQuestion: Boolean(qaValidated),
        returnedAt: null,
        resolvedByFoundItemId: null,
        createdAt: now,
        updatedAt: now,
        approvedAt: null,
      };

      const privateDoc: PrivateItemDetails = {
        itemId: pubRef.id,
        reportCode,
        reporterUid,
        reporterRole: actorRole,
        exactGeo: input.exactGeo ?? null,
        identifyingDetails: input.identifyingDetails.trim(),
        verificationPrompts: qaValidated
          ? [qaValidated.question]
          : input.verificationPrompts ?? [],
        verificationVersion: qaValidated ? 1 : 0,
        duplicateWarnings: input.duplicateWarnings ?? [],
        custodyType: input.custodyType ?? null,
        custodyLocationNote: input.custodyLocationNote ?? null,
        contactPreference: input.contactPreference ?? 'in_app',
        eventTimeExact: input.eventTimeExact ?? null,
        duplicateOfItemId: null,
        moderationNote: null,
        reviewedByUid: null,
        abuseReportCount: 0,
      };

      // Atomic public/private split write (+ server-only salted Q&A secret doc).
      const batch = db.batch();
      batch.set(pubRef, publicDoc);
      batch.set(privRef, privateDoc);
      if (qaValidated) {
        const { salt, hash } = hashVerificationAnswer(qaValidated.normalizedAnswer);
        batch.set(db.collection('itemVerificationSecrets').doc(pubRef.id), {
          itemId: pubRef.id,
          ownerUid: reporterUid,
          question: qaValidated.question,
          answerSalt: salt,
          answerHash: hash,
          version: 1,
          updatedAt: now,
          updatedByUid: reporterUid,
        });
      }
      await batch.commit();

      const publicResult: PublicItemReport = {
        id: publicDoc.id,
        reportCode: publicDoc.reportCode,
        kind: publicDoc.kind,
        name: publicDoc.name,
        category: publicDoc.category,
        publicDescription: publicDoc.publicDescription,
        photoUrls: publicDoc.photoUrls,
        campusLocationId: publicDoc.campusLocationId,
        locationLabel: publicDoc.locationLabel,
        approxGeo: publicDoc.approxGeo,
        eventDate: publicDoc.eventDate,
        approxTimeSlot: publicDoc.approxTimeSlot,
        attributes: publicDoc.attributes,
        condition: publicDoc.condition ?? null,
        status: publicDoc.status,
        isHighValue: publicDoc.isHighValue,
        hasVerificationQuestion: publicDoc.hasVerificationQuestion,
        returnedAt: null,
        resolvedByFoundItemId: null,
        createdAt: publicDoc.createdAt,
        updatedAt: publicDoc.updatedAt,
        approvedAt: publicDoc.approvedAt,
      };
      return publicResult;
    },

    async update(itemId: string, patch: UpdateItemInput): Promise<PublicItemReport> {
      const db = getAdminDb();
      const pubRef = db.collection('itemsPublic').doc(itemId);
      const privRef = db.collection('itemsPrivate').doc(itemId);

      const pubSnap = await pubRef.get();
      if (!pubSnap.exists) {
        throw new AppError('NOT_FOUND', 'Item report not found.');
      }

      const publicPatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      const privatePatch: Record<string, unknown> = {};

      if (patch.name !== undefined) publicPatch.name = patch.name.trim();
      if (patch.category !== undefined) publicPatch.category = patch.category;
      if (patch.publicDescription !== undefined) {
        publicPatch.publicDescription = scrubSensitiveText(patch.publicDescription).sanitized;
      }
      if (patch.photos !== undefined) publicPatch.photoUrls = patch.photos;
      if (patch.eventDate !== undefined) publicPatch.eventDate = patch.eventDate;
      if (patch.attributes !== undefined) publicPatch.attributes = patch.attributes;
      if (patch.condition !== undefined) publicPatch.condition = patch.condition;

      if (patch.identifyingDetails !== undefined) {
        privatePatch.identifyingDetails = patch.identifyingDetails.trim();
      }
      if (patch.verificationPrompts !== undefined) {
        privatePatch.verificationPrompts = patch.verificationPrompts;
      }
      if (patch.custodyType !== undefined) privatePatch.custodyType = patch.custodyType;
      if (patch.custodyLocationNote !== undefined) {
        privatePatch.custodyLocationNote = patch.custodyLocationNote;
      }

      const batch = db.batch();
      batch.update(pubRef, publicPatch);
      if (Object.keys(privatePatch).length > 0) {
        batch.update(privRef, privatePatch);
      }
      await batch.commit();

      const updated = (await pubRef.get()).data() as PublicItemReport;
      return updated;
    },
  };
}
