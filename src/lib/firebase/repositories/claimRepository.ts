import 'server-only';
import crypto from 'node:crypto';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { AppError } from '@/server/security/errors';
import { scrubSensitiveText } from '@/server/security/piiScrubber';
import { evaluateSuspiciousClaim } from '@/server/security/suspiciousClaims';
import type {
  ClaimMessage,
  ClaimRepository,
  ClaimRequest,
  ClaimSummaryForParticipant,
  CreateClaimInput,
  HandoverRecord,
  PaginatedResult,
  PrivateItemDetails,
  PublicItemReport,
} from '@/types';

export const firestoreClaimRepository: ClaimRepository = {
  async create(input: CreateClaimInput, claimantUid: string): Promise<ClaimRequest> {
    const db = getAdminDb();
    const [pubSnap, privSnap, userSnap] = await Promise.all([
      db.collection('itemsPublic').doc(input.itemId).get(),
      db.collection('itemsPrivate').doc(input.itemId).get(),
      db.collection('users').doc(claimantUid).get(),
    ]);

    if (!pubSnap.exists || !privSnap.exists) {
      throw new AppError('NOT_FOUND', 'Target item report was not found.');
    }

    const item = pubSnap.data() as PublicItemReport;
    const priv = privSnap.data() as PrivateItemDetails;

    if (priv.reporterUid === claimantUid) {
      throw new AppError('CONFLICT', 'You cannot submit an ownership claim on your own report.');
    }

    if (
      item.status === 'rejected' ||
      item.status === 'archived' ||
      item.status === 'returned' ||
      item.status === 'claimed'
    ) {
      throw new AppError('CONFLICT', `Claims are closed for items in status "${item.status}".`);
    }

    // Check prior rejections & duplicate answers for suspicious claim scoring.
    const priorSnap = await db
      .collection('claims')
      .where('claimantUid', '==', claimantUid)
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get();

    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const combinedNewAnswer = input.answers.map((a) => a.answer.trim().toLowerCase()).join(' ');
    let rejectedClaimsLast30Days = 0;
    let answerReusedAcrossClaims = false;

    for (const doc of priorSnap.docs) {
      const prev = doc.data() as ClaimRequest;
      if (prev.status === 'rejected' && Date.parse(prev.createdAt) >= thirtyDaysAgoMs) {
        rejectedClaimsLast30Days += 1;
      }
      if (prev.itemId !== input.itemId && combinedNewAnswer.length >= 20) {
        const prevText = prev.answers.map((a) => a.answer.trim().toLowerCase()).join(' ');
        if (prevText && prevText === combinedNewAnswer) {
          answerReusedAcrossClaims = true;
        }
      }
      if (
        prev.itemId === input.itemId &&
        prev.status !== 'withdrawn' &&
        prev.status !== 'rejected'
      ) {
        throw new AppError('CONFLICT', 'You already have an active claim on this item.');
      }
    }

    const userData = userSnap.data() as { createdAt?: string; strikeCount?: number } | undefined;
    const accountAgeHours = userData?.createdAt
      ? Math.max(0, (Date.now() - Date.parse(userData.createdAt)) / (1000 * 60 * 60))
      : 720;
    const secondsSinceItemPublished = item.approvedAt
      ? Math.max(0, (Date.now() - Date.parse(item.approvedAt)) / 1000)
      : 3600;

    const risk = evaluateSuspiciousClaim({
      accountAgeHours,
      isHighValueItem: item.isHighValue,
      rejectedClaimsLast30Days,
      secondsSinceItemPublished,
      answerReusedAcrossClaims,
      strikeCount: Number(userData?.strikeCount ?? 0),
    });

    const ref = db.collection('claims').doc();
    const now = new Date().toISOString();
    const record: ClaimRequest = {
      id: ref.id,
      itemId: input.itemId,
      relatedLostItemId: input.relatedLostItemId ?? null,
      claimantUid,
      finderUid: priv.reporterUid,
      answers: input.answers,
      evidencePaths: input.evidencePaths ?? [],
      status: risk.flagged ? 'flagged' : 'submitted',
      suspicionScore: risk.score,
      suspicionSignals: risk.signals,
      reviewedByUid: null,
      reviewNote: null,
      createdAt: now,
      updatedAt: now,
    };

    const batch = db.batch();
    batch.set(ref, record);
    if (item.status === 'approved' || item.status === 'matched') {
      batch.update(db.collection('itemsPublic').doc(input.itemId), {
        status: 'claim_pending',
        updatedAt: now,
      });
    }
    await batch.commit();

    return record;
  },

  async getById(claimId: string): Promise<ClaimRequest | null> {
    const snap = await getAdminDb().collection('claims').doc(claimId).get();
    if (!snap.exists) return null;
    return snap.data() as ClaimRequest;
  },

  async listByClaimant(
    claimantUid: string,
    cursor?: string
  ): Promise<PaginatedResult<ClaimRequest>> {
    const db = getAdminDb();
    let q: FirebaseFirestore.Query = db
      .collection('claims')
      .where('claimantUid', '==', claimantUid)
      .orderBy('createdAt', 'desc');
    if (cursor) {
      const snap = await db.collection('claims').doc(cursor).get();
      if (snap.exists) q = q.startAfter(snap);
    }
    const snap = await q.limit(DEFAULT_PAGE_SIZE + 1).get();
    const docs = snap.docs.slice(0, DEFAULT_PAGE_SIZE);
    return {
      items: docs.map((d) => d.data() as ClaimRequest),
      nextCursor: snap.docs.length > DEFAULT_PAGE_SIZE ? docs[docs.length - 1]?.id ?? null : null,
    };
  },

  async listByItem(
    itemId: string,
    cursor?: string
  ): Promise<PaginatedResult<ClaimRequest>> {
    const db = getAdminDb();
    let q: FirebaseFirestore.Query = db
      .collection('claims')
      .where('itemId', '==', itemId)
      .orderBy('createdAt', 'desc');
    if (cursor) {
      const snap = await db.collection('claims').doc(cursor).get();
      if (snap.exists) q = q.startAfter(snap);
    }
    const snap = await q.limit(MAX_PAGE_SIZE + 1).get();
    const docs = snap.docs.slice(0, MAX_PAGE_SIZE);
    return {
      items: docs.map((d) => d.data() as ClaimRequest),
      nextCursor: snap.docs.length > MAX_PAGE_SIZE ? docs[docs.length - 1]?.id ?? null : null,
    };
  },

  async getHandoverByClaim(claimId: string): Promise<HandoverRecord | null> {
    const snap = await getAdminDb()
      .collection('handovers')
      .where('claimId', '==', claimId)
      .limit(1)
      .get();
    if (snap.empty) return null;
    const raw = { ...(snap.docs[0]!.data() as Record<string, unknown>) };
    delete raw.verificationCodeHash;
    return raw as unknown as HandoverRecord;
  },
};

export async function listRedactedClaimsForFinder(
  finderUid: string
): Promise<ClaimSummaryForParticipant[]> {
  const snap = await getAdminDb()
    .collection('claims')
    .where('finderUid', '==', finderUid)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();
  return snap.docs.map((d) => {
    const c = d.data() as ClaimRequest;
    return {
      id: c.id,
      itemId: c.itemId,
      flowType: c.flowType,
      status: c.status,
      workflowStatus: c.workflowStatus,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  });
}

export async function listClaimMessages(claimId: string): Promise<ClaimMessage[]> {
  const snap = await getAdminDb()
    .collection('claims')
    .doc(claimId)
    .collection('messages')
    .orderBy('createdAt', 'asc')
    .limit(100)
    .get();
  return snap.docs.map((d) => d.data() as ClaimMessage);
}

export async function postClaimMessage(params: {
  claimId: string;
  senderUid: string;
  senderRoleLabel: ClaimMessage['senderRoleLabel'];
  body: string;
  allowContactInfo: boolean;
}): Promise<ClaimMessage> {
  const db = getAdminDb();
  const ref = db.collection('claims').doc(params.claimId).collection('messages').doc();
  const scrubbed = params.allowContactInfo
    ? { sanitized: params.body.trim(), redacted: false }
    : scrubSensitiveText(params.body.trim());

  const msg: ClaimMessage = {
    id: ref.id,
    claimId: params.claimId,
    senderUid: params.senderUid,
    senderRoleLabel: params.senderRoleLabel,
    body: scrubbed.sanitized,
    redacted: scrubbed.redacted,
    createdAt: new Date().toISOString(),
  };

  await ref.set(msg);
  return msg;
}

export async function confirmHandoverCode(params: {
  claimId: string;
  actorUid: string;
  verificationCode: string;
}): Promise<HandoverRecord> {
  const db = getAdminDb();
  const handoverSnap = await db
    .collection('handovers')
    .where('claimId', '==', params.claimId)
    .limit(1)
    .get();

  if (handoverSnap.empty) {
    throw new AppError('NOT_FOUND', 'No scheduled handover exists for this claim.');
  }

  const handoverDoc = handoverSnap.docs[0]!;
  const handoverRef = handoverDoc.ref;
  const data = handoverDoc.data() as HandoverRecord & { verificationCodeHash: string };

  const isClaimant = data.claimantUid === params.actorUid;
  const isCustodian = data.custodianUid === params.actorUid;
  const isWitness = data.adminWitnessUid === params.actorUid;

  if (!isClaimant && !isCustodian && !isWitness) {
    throw new AppError('FORBIDDEN', 'Only handover participants can confirm completion.');
  }

  const expectedHash = Buffer.from(data.verificationCodeHash, 'hex');
  const suppliedHash = crypto
    .createHash('sha256')
    .update(`${data.id}:${params.verificationCode.trim()}`)
    .digest();

  if (
    expectedHash.length !== suppliedHash.length ||
    !crypto.timingSafeEqual(expectedHash, suppliedHash)
  ) {
    throw new AppError('INVALID_CREDENTIALS', 'Invalid handover verification code.');
  }

  const now = new Date().toISOString();
  const nextClaimantAt = isClaimant ? now : data.claimantConfirmedAt;
  const nextCustodianAt = isCustodian || isWitness ? now : data.custodianConfirmedAt;
  const bothConfirmed = Boolean(nextClaimantAt && nextCustodianAt);

  const batch = db.batch();
  batch.update(handoverRef, {
    claimantConfirmedAt: nextClaimantAt,
    custodianConfirmedAt: nextCustodianAt,
    status: bothConfirmed ? 'completed' : 'awaiting_confirmation',
  });

  if (bothConfirmed) {
    batch.update(db.collection('claims').doc(params.claimId), {
      status: 'completed',
      updatedAt: now,
    });
    batch.update(db.collection('itemsPublic').doc(data.itemId), {
      status: 'returned',
      updatedAt: now,
    });
  }
  await batch.commit();

  const updated = { ...((await handoverRef.get()).data() as Record<string, unknown>) };
  delete updated.verificationCodeHash;
  return updated as unknown as HandoverRecord;
}
