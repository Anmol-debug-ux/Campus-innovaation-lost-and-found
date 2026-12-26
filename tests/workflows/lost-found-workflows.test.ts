import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiResponse, ClaimRequest, ItemDetailResponse, MatchCandidate, PublicItemReport } from '@/types';
import {
  computeApproxGeo,
  DEFAULT_MMMUT_CAMPUS_LOCATIONS,
  haversineDistanceMeters,
} from '@/lib/workflows/campus';
import { detectDuplicateCandidates } from '@/lib/workflows/duplicates';
import {
  handleConfirmHandover,
  handleCreateAbuseReport,
  handleCreateClaim,
  handleCreateItem,
  handleDeleteItem,
  handleDismissMatch,
  handleDuplicateCheck,
  handleGetClaim,
  handleGetHandover,
  handleGetItem,
  handleGetMatches,
  handleListClaims,
  handleListItems,
  handlePostClaimMessage,
  handleUpdateItem,
  handleWithdrawClaim,
} from '@/lib/workflows/handlers';
import { generateHandoverCode, hashHandoverCode, verifyHandoverCode } from '@/lib/workflows/handover';
import { findMatchCandidates, scoreLostFoundPair } from '@/lib/workflows/matching';
import { buildModerationSummary, evaluateClaimSuspicion } from '@/lib/workflows/moderation';
import { redactContactInfo, sanitizePublicDescription, toApproxTimeSlot } from '@/lib/workflows/privacy';
import {
  canTransitionClaimStatus,
  canTransitionItemStatus,
  isMaterialItemEdit,
} from '@/lib/workflows/status';
import {
  isValidStoragePath,
  validateMagicBytes,
  validateUploadMetadata,
} from '@/lib/workflows/uploads';
import { createInMemoryHarness } from './in-memory-adapter';

function seedUsers(harness: ReturnType<typeof createInMemoryHarness>) {
  harness.users.set('student_a', {
    uid: 'student_a',
    role: 'student',
    accountStatus: 'active',
    emailVerified: false,
    phoneVerified: true,
    permissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    strikeCount: 0,
  });
  harness.users.set('student_b', {
    uid: 'student_b',
    role: 'student',
    accountStatus: 'active',
    emailVerified: false,
    phoneVerified: true,
    permissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    strikeCount: 0,
  });
  harness.users.set('student_c', {
    uid: 'student_c',
    role: 'student',
    accountStatus: 'active',
    emailVerified: false,
    phoneVerified: true,
    permissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    strikeCount: 0,
  });
  harness.users.set('student_unverified', {
    uid: 'student_unverified',
    role: 'student',
    accountStatus: 'pending_otp',
    emailVerified: false,
    phoneVerified: false,
    permissions: [],
    createdAt: '2026-12-26T07:00:00.000Z',
    strikeCount: 0,
  });
  harness.users.set('visitor_unverified', {
    uid: 'visitor_unverified',
    role: 'visitor',
    accountStatus: 'pending_verification',
    emailVerified: false,
    phoneVerified: false,
    permissions: [],
    createdAt: '2026-12-26T07:00:00.000Z',
    strikeCount: 0,
  });
  harness.users.set('disabled_user', {
    uid: 'disabled_user',
    role: 'student',
    accountStatus: 'disabled',
    emailVerified: false,
    phoneVerified: true,
    permissions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    strikeCount: 2,
  });
  harness.users.set('admin_1', {
    uid: 'admin_1',
    role: 'admin',
    accountStatus: 'active',
    emailVerified: true,
    phoneVerified: true,
    permissions: ['items:moderate', 'claims:review', 'abuse:manage'],
    createdAt: '2025-01-01T00:00:00.000Z',
    strikeCount: 0,
  });
}

function makeRequest(
  path: string,
  options: { method?: string; uid?: string; body?: unknown; origin?: string } = {},
): Request {
  const headers: Record<string, string> = {};
  if (options.uid) headers.authorization = `Bearer ${options.uid}`;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.origin) headers.origin = options.origin;
  return new Request(`https://lostlink.mmmut.example${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

async function readJson<T>(res: Response): Promise<ApiResponse<T>> {
  return (await res.json()) as ApiResponse<T>;
}

test('lost report creation splits public/private data, scrubs PII, and fuzzes hostel coordinates', async () => {
  const harness = createInMemoryHarness();
  seedUsers(harness);

  const res = await handleCreateItem(
    makeRequest('/api/items', {
      method: 'POST',
      uid: 'student_a',
      body: {
        kind: 'lost',
        name: 'Black Casio fx-991EX Calculator',
        category: 'Electronics',
        publicDescription: 'Lost near study desk, contact me at 9876543210 or test@mmmut.ac.in roll 2023021045.',
        campusLocationId: 'hostel-zone',
        exactGeo: { lat: 26.72811, lng: 83.43211 },
        eventDate: '2026-12-25',
        eventTimeExact: '14:35',
        attributes: { color: 'Black', brand: 'Casio' },
        isHighValue: true,
        identifyingDetails: 'Cracked corner and name initials AK etched on back cover',
        verificationPrompts: ['What initials are etched on the back cover?'],
      },
    }),
    harness.deps,
  );

  assert.equal(res.status, 201);
  const body = await readJson<{ item: PublicItemReport; piiRedacted: boolean }>(res);
  assert.equal(body.ok, true);
  assert.equal(body.data.piiRedacted, true);
  assert.equal(body.data.item.status, 'pending_review');
  assert.equal(body.data.item.approxTimeSlot, 'afternoon');
  assert.equal(body.data.item.publicDescription.includes('9876543210'), false);
  assert.equal(body.data.item.publicDescription.includes('test@mmmut.ac.in'), false);
  assert.equal(body.data.item.publicDescription.includes('2023021045'), false);
  assert.ok(body.data.item.approxGeo.radiusMeters >= 90);
  assert.notEqual(body.data.item.approxGeo.lat, 26.72811);
  assert.equal(toApproxTimeSlot('22:15'), 'night');

  const priv = harness.privateItems.get(body.data.item.id)!;
  assert.equal(priv.identifyingDetails.includes('AK'), true);
  assert.equal(priv.eventTimeExact, '14:35');
});

test('found report requires custodyType and stores custody info privately', async () => {
  const harness = createInMemoryHarness();
  seedUsers(harness);

  const invalidRes = await handleCreateItem(
    makeRequest('/api/items', {
      method: 'POST',
      uid: 'student_b',
      body: {
        kind: 'found',
        name: 'Casio Scientific Calculator',
        category: 'Electronics',
        publicDescription: 'Found sitting on a reading table inside Central Library.',
        campusLocationId: 'central-library',
        eventDate: '2026-12-25',
        identifyingDetails: 'Has a small green sticker inside the lid',
      },
    }),
    harness.deps,
  );
  assert.equal(invalidRes.status, 422);

  const validRes = await handleCreateItem(
    makeRequest('/api/items', {
      method: 'POST',
      uid: 'student_b',
      body: {
        kind: 'found',
        name: 'Casio Scientific Calculator',
        category: 'Electronics',
        publicDescription: 'Found sitting on a reading table inside Central Library.',
        campusLocationId: 'central-library',
        eventDate: '2026-12-25',
        attributes: { color: 'Black', brand: 'Casio' },
        identifyingDetails: 'Has a small green sticker inside the lid',
        custodyType: 'security_desk',
        custodyLocationNote: 'Handed to Main Gate guard desk register #12',
      },
    }),
    harness.deps,
  );
  assert.equal(validRes.status, 201);
  const body = await readJson<{ item: PublicItemReport }>(validRes);
  assert.equal(body.ok, true);
  const priv = harness.privateItems.get(body.data.item.id)!;
  assert.equal(priv.custodyType, 'security_desk');
  assert.equal(priv.custodyLocationNote?.includes('register #12'), true);

  // Public viewer sees NO privateDetails after approval
  harness.setItemStatus(body.data.item.id, 'approved');
  const publicView = await handleGetItem(
    makeRequest(`/api/items/${body.data.item.id}`),
    body.data.item.id,
    harness.deps,
  );
  const detail = await readJson<ItemDetailResponse>(publicView);
  assert.equal(detail.ok, true);
  assert.equal(detail.data.isOwner, false);
  assert.equal(detail.data.privateDetails, undefined);
});

test('upload validation enforces MIME allow-list, size cap, magic bytes, and blocks SVG/traversal', () => {
  assert.equal(
    validateUploadMetadata({ name: 'photo.jpg', type: 'image/jpeg', size: 2048 }, 'item_photo').valid,
    true,
  );
  assert.equal(
    validateUploadMetadata({ name: 'xss.svg', type: 'image/svg+xml', size: 512 }, 'item_photo').valid,
    false,
  );
  assert.equal(
    validateUploadMetadata({ name: 'big.png', type: 'image/png', size: 6 * 1024 * 1024 }, 'item_photo')
      .valid,
    false,
  );
  assert.equal(
    validateUploadMetadata({ name: 'receipt.pdf', type: 'application/pdf', size: 1024 }, 'item_photo')
      .valid,
    false,
  );
  assert.equal(
    validateUploadMetadata({ name: 'receipt.pdf', type: 'application/pdf', size: 1024 }, 'claim_evidence')
      .valid,
    true,
  );
  assert.equal(
    validateUploadMetadata({ name: 'fake.jpg', type: 'image/png', size: 1024 }, 'item_photo').valid,
    false,
  );
  assert.equal(
    validateUploadMetadata({ name: '../evil.png', type: 'image/png', size: 1024 }, 'item_photo').valid,
    false,
  );

  // Magic byte verification
  assert.equal(
    validateMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]), 'image/jpeg', 'item_photo').valid,
    true,
  );
  assert.equal(
    validateMagicBytes(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      'image/png',
      'item_photo',
    ).valid,
    true,
  );
  assert.equal(
    validateMagicBytes(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
      'image/webp',
      'item_photo',
    ).valid,
    true,
  );
  assert.equal(
    validateMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), 'application/pdf', 'claim_evidence')
      .valid,
    true,
  );
  // Spoofed SVG bytes pretending to be JPEG
  assert.equal(
    validateMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67]), 'image/jpeg', 'item_photo').valid,
    false,
  );

  // Storage path validation
  assert.equal(
    isValidStoragePath('/public/items/item_1/123e4567-e89b-12d3-a456-426614174000.jpg', 'item_photo'),
    true,
  );
  assert.equal(
    isValidStoragePath('/public/items/item_1/123e4567-e89b-12d3-a456-426614174000.svg', 'item_photo'),
    false,
  );
  assert.equal(
    isValidStoragePath('/private/claims/claim_1/../secret.pdf', 'claim_evidence'),
    false,
  );
  assert.equal(
    isValidStoragePath('/private/claims/claim_1/123e4567-e89b-12d3-a456-426614174000.pdf', 'claim_evidence'),
    true,
  );
});

test('search, filtering, pagination, and non-public status gating work cleanly', async () => {
  const harness = createInMemoryHarness();
  seedUsers(harness);

  const payloads = [
    { kind: 'lost', name: 'Blue Steel Water Bottle', category: 'Water Bottles & Essentials', loc: 'sports-ground', date: '2026-12-20', status: 'approved' as const },
    { kind: 'found', name: 'HP Laptop Charger 65W', category: 'Electronics', loc: 'cse-department', date: '2026-12-22', status: 'approved' as const },
    { kind: 'lost', name: 'MacBook Charger USB-C', category: 'Electronics', loc: 'central-library', date: '2026-12-24', status: 'approved' as const },
    { kind: 'lost', name: 'Pending Private Wallet', category: 'Bags & Wallets', loc: 'cafeteria-sac', date: '2026-12-25', status: 'pending_review' as const },
  ];

  for (const p of payloads) {
    const res = await handleCreateItem(
      makeRequest('/api/items', {
        method: 'POST',
        uid: 'student_a',
        body: {
          kind: p.kind,
          name: p.name,
          category: p.category,
          publicDescription: `Sample report description for ${p.name} on campus.`,
          campusLocationId: p.loc,
          eventDate: p.date,
          identifyingDetails: 'Internal distinguishing feature',
          ...(p.kind === 'found' ? { custodyType: 'with_finder' } : {}),
        },
      }),
      harness.deps,
    );
    const created = await readJson<{ item: PublicItemReport }>(res);
    assert.equal(created.ok, true);
    if (p.status === 'approved') {
      harness.setItemStatus(created.data.item.id, 'approved');
    }
  }

  // Public query must hide pending_review item
  const allRes = await handleListItems(makeRequest('/api/items?limit=2'), harness.deps);
  const page1 = await readJson<PublicItemReport[]>(allRes);
  assert.equal(page1.ok, true);
  assert.equal(page1.data.length, 2);
  assert.equal(page1.meta?.total, 3);
  assert.ok(page1.meta?.nextCursor);

  const page2Res = await handleListItems(
    makeRequest(`/api/items?limit=2&cursor=${page1.meta?.nextCursor}`),
    harness.deps,
  );
  const page2 = await readJson<PublicItemReport[]>(page2Res);
  assert.equal(page2.ok, true);
  assert.equal(page2.data.length, 1);
  assert.equal(page2.meta?.nextCursor, null);

  // Category + keyword search
  const elecRes = await handleListItems(
    makeRequest('/api/items?category=Electronics&q=charger&from=2026-12-21&to=2026-12-25'),
    harness.deps,
  );
  const elec = await readJson<PublicItemReport[]>(elecRes);
  assert.equal(elec.ok, true);
  assert.equal(elec.data.length, 2);

  // Non-admin cannot query pending_review status
  const forbiddenRes = await handleListItems(
    makeRequest('/api/items?status=pending_review', { uid: 'student_a' }),
    harness.deps,
  );
  assert.equal(forbiddenRes.status, 403);
});

test('duplicate detection catches similar same-kind reports and ignores opposite kind / archived', async () => {
  const harness = createInMemoryHarness();
  seedUsers(harness);

  const first = await handleCreateItem(
    makeRequest('/api/items', {
      method: 'POST',
      uid: 'student_a',
      body: {
        kind: 'lost',
        name: 'Black Leather Wallet',
        category: 'Bags & Wallets',
        publicDescription: 'Lost black leather bifold wallet near Central Library reading room.',
        campusLocationId: 'central-library',
        eventDate: '2026-12-24',
        identifyingDetails: 'Contains student metro card',
      },
    }),
    harness.deps,
  );
  const firstBody = await readJson<{ item: PublicItemReport }>(first);
  assert.equal(firstBody.ok, true);
  harness.setItemStatus(firstBody.data.item.id, 'approved');

  const dupRes = await handleDuplicateCheck(
    makeRequest('/api/items/duplicate-check', {
      method: 'POST',
      uid: 'student_b',
      body: {
        kind: 'lost',
        name: 'Black Leather Wallet',
        category: 'Bags & Wallets',
        campusLocationId: 'central-library',
        eventDate: '2026-12-24',
        publicDescription: 'Black leather wallet lost inside Central Library.',
      },
    }),
    harness.deps,
  );
  assert.equal(dupRes.status, 200);
  const dupBody = await readJson<{ candidates: { itemId: string; similarity: number }[] }>(dupRes);
  assert.equal(dupBody.ok, true);
  assert.equal(dupBody.data.candidates.length, 1);
  assert.equal(dupBody.data.candidates[0].itemId, firstBody.data.item.id);
  assert.ok(dupBody.data.candidates[0].similarity >= 70);

  // Opposite kind is NOT flagged as duplicate
  const foundCheck = detectDuplicateCandidates(
    {
      kind: 'found',
      name: 'Black Leather Wallet',
      category: 'Bags & Wallets',
      campusLocationId: 'central-library',
      eventDate: '2026-12-24',
    },
    [...harness.publicItems.values()],
  );
  assert.equal(foundCheck.length, 0);
});

test('matching engine scores compatible lost/found pairs with explainable non-private reasons', async () => {
  const harness = createInMemoryHarness();
  seedUsers(harness);
  const lib = DEFAULT_MMMUT_CAMPUS_LOCATIONS.find((l) => l.id === 'central-library')!;
  const lhc = DEFAULT_MMMUT_CAMPUS_LOCATIONS.find((l) => l.id === 'academic-block')!;

  const lostItem: PublicItemReport = {
    id: 'lost_1',
    kind: 'lost',
    name: 'Sony Wireless Earbuds Black',
    category: 'Electronics',
    publicDescription: 'Matte black Sony wireless earbuds charging case misplaced near library desk.',
    photoUrls: [],
    campusLocationId: lib.id,
    locationLabel: lib.name,
    approxGeo: computeApproxGeo(lib, 'lost_1', true),
    eventDate: '2026-12-24',
    approxTimeSlot: 'afternoon',
    attributes: { color: 'Black', brand: 'Sony' },
    status: 'approved',
    isHighValue: true,
    approvedAt: '2026-12-24T12:00:00.000Z',
    createdAt: '2026-12-24T12:00:00.000Z',
    updatedAt: '2026-12-24T12:00:00.000Z',
  };
  const foundGood: PublicItemReport = {
    id: 'found_1',
    kind: 'found',
    name: 'Black Sony Wireless Earbuds Case',
    category: 'Electronics',
    publicDescription: 'Found Sony matte black wireless earbuds near reading area.',
    photoUrls: [],
    campusLocationId: lhc.id,
    locationLabel: lhc.name,
    approxGeo: computeApproxGeo(lhc, 'found_1', true),
    eventDate: '2026-12-25',
    approxTimeSlot: 'morning',
    attributes: { color: 'Black', brand: 'Sony' },
    status: 'approved',
    isHighValue: true,
    approvedAt: '2026-12-25T10:00:00.000Z',
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  };
  const foundUnrelated: PublicItemReport = {
    id: 'found_2',
    kind: 'found',
    name: 'Red Cricket Cap',
    category: 'Clothing & Accessories',
    publicDescription: 'Red fabric cap left near stadium bleachers.',
    photoUrls: [],
    campusLocationId: 'sports-ground',
    locationLabel: 'Sports Ground & Stadium',
    approxGeo: { lat: 26.7289, lng: 83.4352, radiusMeters: 60 },
    eventDate: '2026-11-10',
    approxTimeSlot: 'evening',
    attributes: { color: 'Red' },
    status: 'approved',
    isHighValue: false,
    approvedAt: '2026-11-10T18:00:00.000Z',
    createdAt: '2026-11-10T18:00:00.000Z',
    updatedAt: '2026-11-10T18:00:00.000Z',
  };

  assert.ok(haversineDistanceMeters(lib.center, lhc.center) < 200);
  const scored = scoreLostFoundPair(lostItem, foundGood);
  assert.ok(scored.score >= 70);
  assert.ok(scored.explanations.some((e) => e.signal === 'category'));
  assert.ok(scored.explanations.some((e) => e.signal === 'location'));
  assert.ok(scored.explanations.some((e) => e.signal === 'attributes'));

  const candidates = findMatchCandidates(lostItem, [foundGood, foundUnrelated]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].foundItemId, 'found_1');
  assert.equal(candidates[0].status, 'suggested'); // Never auto-confirmed

  // API authorization check: only reporter or admin can fetch/dismiss matches
  harness.publicItems.set('lost_1', lostItem);
  harness.privateItems.set('lost_1', {
    itemId: 'lost_1',
    reporterUid: 'student_a',
    reporterRole: 'student',
    exactGeo: null,
    identifyingDetails: 'Serial SN-999999',
    verificationPrompts: [],
    custodyType: null,
    custodyLocationNote: null,
    contactPreference: 'in_app',
    eventTimeExact: null,
    duplicateOfItemId: null,
    moderationNote: null,
    reviewedByUid: null,
    abuseReportCount: 0,
  });
  harness.publicItems.set('found_1', foundGood);
  harness.privateItems.set('found_1', {
    itemId: 'found_1',
    reporterUid: 'student_b',
    reporterRole: 'student',
    exactGeo: null,
    identifyingDetails: 'Scratched bottom edge',
    verificationPrompts: [],
    custodyType: 'security_desk',
    custodyLocationNote: null,
    contactPreference: 'in_app',
    eventTimeExact: null,
    duplicateOfItemId: null,
    moderationNote: null,
    reviewedByUid: null,
    abuseReportCount: 0,
  });

  const deniedMatches = await handleGetMatches(
    makeRequest('/api/matches/lost_1', { uid: 'student_c' }),
    'lost_1',
    harness.deps,
  );
  assert.equal(deniedMatches.status, 403);

  const ownerMatchesRes = await handleGetMatches(
    makeRequest('/api/matches/lost_1', { uid: 'student_a' }),
    'lost_1',
    harness.deps,
  );
  assert.equal(ownerMatchesRes.status, 200);
  const ownerMatches = await readJson<{ matches: MatchCandidate[] }>(ownerMatchesRes);
  assert.equal(ownerMatches.ok, true);
  assert.equal(ownerMatches.data.matches.length, 1);
  // Explanations must never leak private identifyingDetails
  assert.equal(
    JSON.stringify(ownerMatches.data.matches).includes('Scratched bottom edge'),
    false,
  );

  const dismissRes = await handleDismissMatch(
    makeRequest(`/api/matches/${ownerMatches.data.matches[0].id}/dismiss`, {
      method: 'POST',
      uid: 'student_a',
    }),
    ownerMatches.data.matches[0].id,
    harness.deps,
  );
  assert.equal(dismissRes.status, 200);
  const afterDismiss = await handleGetMatches(
    makeRequest('/api/matches/lost_1', { uid: 'student_a' }),
    'lost_1',
    harness.deps,
  );
  const afterBody = await readJson<{ matches: MatchCandidate[] }>(afterDismiss);
  assert.equal(afterBody.ok, true);
  assert.equal(afterBody.data.matches.length, 0);
});

test('claim workflow enforces self-claim guard, redacted finder view, chat PII redaction, and dual-confirmed handover', async () => {
  const harness = createInMemoryHarness('2026-12-26T08:00:00.000Z');
  seedUsers(harness);

  const createRes = await handleCreateItem(
    makeRequest('/api/items', {
      method: 'POST',
      uid: 'student_b',
      body: {
        kind: 'found',
        name: 'Samsung Tablet S9',
        category: 'Electronics',
        publicDescription: 'Found silver tablet inside the lecture hall complex after class.',
        campusLocationId: 'academic-block',
        eventDate: '2026-12-25',
        isHighValue: true,
        identifyingDetails: 'Blue wallpaper with campus cat photo',
        custodyType: 'security_desk',
      },
    }),
    harness.deps,
  );
  const createdItemBody = await readJson<{ item: PublicItemReport }>(createRes);
  assert.equal(createdItemBody.ok, true);
  const itemId = createdItemBody.data.item.id;
  harness.setItemStatus(itemId, 'approved', '2026-12-26T07:59:30.000Z');

  // Self-claim rejected
  const selfClaim = await handleCreateClaim(
    makeRequest('/api/claims', {
      method: 'POST',
      uid: 'student_b',
      body: {
        itemId,
        answers: [{ prompt: 'Wallpaper', answer: 'Blue wallpaper with campus cat' }],
      },
    }),
    harness.deps,
  );
  assert.equal(selfClaim.status, 400);

  // Legitimate claim submitted by student_a
  const claimRes = await handleCreateClaim(
    makeRequest('/api/claims', {
      method: 'POST',
      uid: 'student_a',
      body: {
        itemId,
        answers: [{ prompt: 'Wallpaper', answer: 'Blue wallpaper showing a campus cat photo' }],
      },
    }),
    harness.deps,
  );
  assert.equal(claimRes.status, 201);
  const claimBody = await readJson<{ claim: ClaimRequest }>(claimRes);
  assert.equal(claimBody.ok, true);
  const claimId = claimBody.data.claim.id;
  assert.equal(harness.publicItems.get(itemId)?.status, 'claim_pending');

  // Duplicate active claim blocked
  const dupClaim = await handleCreateClaim(
    makeRequest('/api/claims', {
      method: 'POST',
      uid: 'student_a',
      body: {
        itemId,
        answers: [{ prompt: 'Wallpaper', answer: 'Trying again' }],
      },
    }),
    harness.deps,
  );
  assert.equal(dupClaim.status, 409);

  // Finder gets redacted ClaimSummaryForParticipant (no answers/evidence)
  const finderViewRes = await handleGetClaim(
    makeRequest(`/api/claims/${claimId}`, { uid: 'student_b' }),
    claimId,
    harness.deps,
  );
  assert.equal(finderViewRes.status, 200);
  const finderViewText = await finderViewRes.text();
  assert.equal(finderViewText.includes('campus cat'), false);

  // Unrelated user gets 403
  const strangerView = await handleGetClaim(
    makeRequest(`/api/claims/${claimId}`, { uid: 'student_c' }),
    claimId,
    harness.deps,
  );
  assert.equal(strangerView.status, 403);

  // Pre-approval chat redacts phone & email
  const msgRes = await handlePostClaimMessage(
    makeRequest(`/api/claims/${claimId}/messages`, {
      method: 'POST',
      uid: 'student_a',
      body: { body: 'Call me on +91 9876543210 or email me@example.com please' },
    }),
    claimId,
    harness.deps,
  );
  assert.equal(msgRes.status, 201);
  const msgBody = await readJson<{ message: { body: string; redacted: boolean } }>(msgRes);
  assert.equal(msgBody.ok, true);
  assert.equal(msgBody.data.message.redacted, true);
  assert.equal(msgBody.data.message.body.includes('9876543210'), false);
  assert.equal(msgBody.data.message.body.includes('me@example.com'), false);

  // Handover blocked pre-approval
  const earlyHandover = await handleGetHandover(
    makeRequest(`/api/claims/${claimId}/handover`, { uid: 'student_a' }),
    claimId,
    harness.deps,
  );
  assert.equal(earlyHandover.status, 403);

  // Admin approves claim and schedules handover
  await harness.deps.claims.updateStatus(claimId, 'approved');
  const code = generateHandoverCode();
  harness.seedHandover({
    claimId,
    itemId,
    claimantUid: 'student_a',
    custodianUid: 'student_b',
    code,
  });
  harness.setItemStatus(itemId, 'handover_pending');

  // Handover fetch omits verificationCodeHash
  const handoverRes = await handleGetHandover(
    makeRequest(`/api/claims/${claimId}/handover`, { uid: 'student_a' }),
    claimId,
    harness.deps,
  );
  assert.equal(handoverRes.status, 200);
  const handoverText = await handoverRes.text();
  assert.equal(handoverText.includes('verificationCodeHash'), false);

  // Wrong code rejected (401)
  const wrongCodeRes = await handleConfirmHandover(
    makeRequest(`/api/claims/${claimId}/handover/confirm`, {
      method: 'POST',
      uid: 'student_a',
      body: { verificationCode: 'ZZZZZZ' },
    }),
    claimId,
    harness.deps,
  );
  assert.equal(wrongCodeRes.status, 401);

  // Claimant confirms first -> not returned yet
  const confirm1 = await handleConfirmHandover(
    makeRequest(`/api/claims/${claimId}/handover/confirm`, {
      method: 'POST',
      uid: 'student_a',
      body: { verificationCode: code },
    }),
    claimId,
    harness.deps,
  );
  assert.equal(confirm1.status, 200);
  const c1Body = await readJson<{ itemReturned: boolean }>(confirm1);
  assert.equal(c1Body.ok, true);
  assert.equal(c1Body.data.itemReturned, false);
  assert.notEqual(harness.publicItems.get(itemId)?.status, 'returned');

  // Duplicate same-side confirmation rejected
  const dupConfirm = await handleConfirmHandover(
    makeRequest(`/api/claims/${claimId}/handover/confirm`, {
      method: 'POST',
      uid: 'student_a',
      body: { verificationCode: code },
    }),
    claimId,
    harness.deps,
  );
  assert.equal(dupConfirm.status, 409);

  // Custodian confirms -> item marked returned & audit appended
  const confirm2 = await handleConfirmHandover(
    makeRequest(`/api/claims/${claimId}/handover/confirm`, {
      method: 'POST',
      uid: 'student_b',
      body: { verificationCode: code },
    }),
    claimId,
    harness.deps,
  );
  assert.equal(confirm2.status, 200);
  const c2Body = await readJson<{ itemReturned: boolean }>(confirm2);
  assert.equal(c2Body.ok, true);
  assert.equal(c2Body.data.itemReturned, true);
  assert.equal(harness.publicItems.get(itemId)?.status, 'returned');
  assert.equal(harness.claims.get(claimId)?.status, 'completed');
  assert.equal(harness.auditLogs.some((a) => a.action === 'handover.completed'), true);
});

test('suspicious claim detection, abuse auto-flagging, moderation summary, and handover crypto', async () => {
  const harness = createInMemoryHarness('2026-12-26T08:00:00.000Z');
  seedUsers(harness);

  // Verify constant-time hash helper
  const h = hashHandoverCode('7K4P9M');
  assert.equal(verifyHandoverCode('7k4p9m', h), true);
  assert.equal(verifyHandoverCode('7K4P9N', h), false);

  const highValueItem: PublicItemReport = {
    id: 'hv_1',
    kind: 'found',
    name: 'iPhone 15 Pro',
    category: 'Electronics',
    publicDescription: 'Found smartphone near cafeteria.',
    photoUrls: [],
    campusLocationId: 'cafeteria-sac',
    locationLabel: 'Cafeteria & Student Activity Centre',
    approxGeo: { lat: 26.7309, lng: 83.4348, radiusMeters: 90 },
    eventDate: '2026-12-26',
    approxTimeSlot: 'morning',
    attributes: {},
    status: 'approved',
    isHighValue: true,
    approvedAt: '2026-12-26T07:59:30.000Z',
    createdAt: '2026-12-26T07:59:00.000Z',
    updatedAt: '2026-12-26T07:59:30.000Z',
  };

  const suspicion = evaluateClaimSuspicion({
    accountCreatedAtIso: '2026-12-26T05:00:00.000Z',
    item: highValueItem,
    answers: [{ prompt: 'Case', answer: 'Black matte case with cracked corner sticker' }],
    rejectedClaimsLast30Days: 3,
    priorClaimsByClaimant: [
      {
        id: 'old_c',
        itemId: 'other_item',
        relatedLostItemId: null,
        claimantUid: 'u',
        finderUid: 'f',
        answers: [{ prompt: 'Case', answer: 'Black matte case with cracked corner sticker' }],
        evidencePaths: [],
        status: 'rejected',
        suspicionScore: 0,
        suspicionSignals: [],
        reviewedByUid: null,
        reviewNote: null,
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T00:00:00.000Z',
      },
    ],
    openAbuseReportsAgainstClaimant: 1,
    strikeCount: 1,
    nowIso: '2026-12-26T08:00:00.000Z',
  });
  assert.equal(suspicion.shouldFlag, true);
  assert.ok(suspicion.score >= 95);
  assert.equal(suspicion.signals.length, 5);

  // 3 abuse reports auto-flag an approved item
  harness.publicItems.set(highValueItem.id, highValueItem);
  harness.privateItems.set(highValueItem.id, {
    itemId: highValueItem.id,
    reporterUid: 'student_b',
    reporterRole: 'student',
    exactGeo: null,
    identifyingDetails: 'IMEI ending 1234',
    verificationPrompts: [],
    custodyType: 'security_desk',
    custodyLocationNote: null,
    contactPreference: 'in_app',
    eventTimeExact: null,
    duplicateOfItemId: 'dup_0',
    moderationNote: null,
    reviewedByUid: null,
    abuseReportCount: 0,
  });

  for (const reporter of ['student_a', 'student_b', 'student_c']) {
    const r = await handleCreateAbuseReport(
      makeRequest('/api/abuse-reports', {
        method: 'POST',
        uid: reporter,
        body: {
          targetType: 'item',
          targetId: highValueItem.id,
          reason: 'fake_listing',
          details: 'This listing looks fabricated based on campus timings.',
        },
      }),
      harness.deps,
    );
    assert.equal(r.status, 201);
  }
  assert.equal(harness.publicItems.get(highValueItem.id)?.status, 'flagged');

  const summary = buildModerationSummary(
    [...harness.publicItems.values()],
    [...harness.privateItems.values()],
    [...harness.claims.values()],
    harness.abuseReports,
  );
  assert.equal(summary.flaggedItemsCount, 1);
  assert.equal(summary.duplicateSuspectedItemsCount, 1);
  assert.equal(summary.openAbuseReportsCount, 3);
  assert.equal(summary.itemsWithAbuseReports[0]?.abuseReportCount, 3);
});

test('unauthorized access, CSRF check, status transitions, material edits, and claim withdrawal', async () => {
  const harness = createInMemoryHarness();
  seedUsers(harness);

  // Unauthenticated mutation -> 401
  const unauth = await handleCreateItem(
    makeRequest('/api/items', { method: 'POST', body: {} }),
    harness.deps,
  );
  assert.equal(unauth.status, 401);

  // Unverified student OTP -> 403
  const otpDenied = await handleCreateItem(
    makeRequest('/api/items', { method: 'POST', uid: 'student_unverified', body: {} }),
    harness.deps,
  );
  assert.equal(otpDenied.status, 403);

  // Unverified visitor email -> 403
  const emailDenied = await handleCreateItem(
    makeRequest('/api/items', { method: 'POST', uid: 'visitor_unverified', body: {} }),
    harness.deps,
  );
  assert.equal(emailDenied.status, 403);

  // Disabled account -> 403
  const disabledDenied = await handleCreateItem(
    makeRequest('/api/items', { method: 'POST', uid: 'disabled_user', body: {} }),
    harness.deps,
  );
  assert.equal(disabledDenied.status, 403);

  // Cross-origin cookie mutation -> 403
  const csrfDenied = await handleCreateItem(
    makeRequest('/api/items', { method: 'POST', origin: 'https://evil.example', body: {} }),
    harness.deps,
  );
  assert.equal(csrfDenied.status, 403);

  // Create & approve item owned by student_a
  const res = await handleCreateItem(
    makeRequest('/api/items', {
      method: 'POST',
      uid: 'student_a',
      body: {
        kind: 'found',
        name: 'Calculus Textbook',
        category: 'Books & Notes',
        publicDescription: 'Hardcover calculus textbook found on bench near ECE block.',
        campusLocationId: 'ece-ee-department',
        eventDate: '2026-12-23',
        identifyingDetails: 'Name written softly on page 42',
        custodyType: 'department_office',
      },
    }),
    harness.deps,
  );
  const createdBody = await readJson<{ item: PublicItemReport }>(res);
  assert.equal(createdBody.ok, true);
  const itemId = createdBody.data.item.id;
  harness.setItemStatus(itemId, 'approved');

  // Non-owner edit/delete denied (403)
  assert.equal(
    (
      await handleUpdateItem(
        makeRequest(`/api/items/${itemId}`, {
          method: 'PATCH',
          uid: 'student_b',
          body: { name: 'Hijacked Title' },
        }),
        itemId,
        harness.deps,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handleDeleteItem(
        makeRequest(`/api/items/${itemId}`, { method: 'DELETE', uid: 'student_b' }),
        itemId,
        harness.deps,
      )
    ).status,
    403,
  );

  // Material edit on approved item reverts status to pending_review
  assert.equal(isMaterialItemEdit({ name: 'New Name' }), true);
  assert.equal(isMaterialItemEdit({ custodyLocationNote: 'Updated shelf' }), false);
  const editRes = await handleUpdateItem(
    makeRequest(`/api/items/${itemId}`, {
      method: 'PATCH',
      uid: 'student_a',
      body: { name: 'Thomas Calculus Textbook' },
    }),
    itemId,
    harness.deps,
  );
  assert.equal(editRes.status, 200);
  assert.equal(harness.publicItems.get(itemId)?.status, 'pending_review');

  // Approve again, claim, withdraw -> item reopens to approved
  harness.setItemStatus(itemId, 'approved');
  const cRes = await handleCreateClaim(
    makeRequest('/api/claims', {
      method: 'POST',
      uid: 'student_b',
      body: { itemId, answers: [{ prompt: 'Page 42', answer: 'My initials written in pencil' }] },
    }),
    harness.deps,
  );
  const createdClaimBody = await readJson<{ claim: ClaimRequest }>(cRes);
  assert.equal(createdClaimBody.ok, true);
  const claimId = createdClaimBody.data.claim.id;
  assert.equal(harness.publicItems.get(itemId)?.status, 'claim_pending');

  // Reporter cannot archive while claim_pending
  assert.equal(
    (
      await handleDeleteItem(
        makeRequest(`/api/items/${itemId}`, { method: 'DELETE', uid: 'student_a' }),
        itemId,
        harness.deps,
      )
    ).status,
    409,
  );

  // Non-claimant cannot withdraw
  assert.equal(
    (
      await handleWithdrawClaim(
        makeRequest(`/api/claims/${claimId}/withdraw`, { method: 'POST', uid: 'student_a' }),
        claimId,
        harness.deps,
      )
    ).status,
    403,
  );

  // Claimant withdraws -> item returns to approved
  const wRes = await handleWithdrawClaim(
    makeRequest(`/api/claims/${claimId}/withdraw`, { method: 'POST', uid: 'student_b' }),
    claimId,
    harness.deps,
  );
  assert.equal(wRes.status, 200);
  assert.equal(harness.publicItems.get(itemId)?.status, 'approved');

  // Disallowed status transitions
  assert.equal(canTransitionItemStatus('returned', 'approved'), false);
  assert.equal(canTransitionItemStatus('archived', 'pending_review'), false);
  assert.equal(canTransitionClaimStatus('withdrawn', 'approved'), false);
  assert.equal(canTransitionClaimStatus('completed', 'rejected'), false);

  // Redaction preserves ordinary short numbers like years/prices
  const safeText = redactContactInfo('Lost in 2026 near gate 2, worth Rs 500');
  assert.equal(safeText.redacted, false);
  const scrubbed = sanitizePublicDescription('Call 9123456789 or 2024010012');
  assert.equal(scrubbed.redacted, true);

  // listMyClaims returns redacted received summary for finder
  const listRes = await handleListClaims(
    makeRequest('/api/claims', { uid: 'student_a' }),
    harness.deps,
  );
  assert.equal(listRes.status, 200);
  const listText = await listRes.text();
  assert.equal(listText.includes('My initials written in pencil'), false);
});
