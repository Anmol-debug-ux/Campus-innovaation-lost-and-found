# LostLink — Database & Storage Schema

Database: **Cloud Firestore (Native Mode)**, recommended region: **`asia-south1` (Mumbai)**.  
Object Storage: **Firebase Cloud Storage**, same region.

> **Security invariant:** Firestore rules enforce access per document, not per field. Sensitive fields MUST live in separate private collections (`rollNumberDirectory`, `studentEligibility`, `itemsPrivate`, `claims`, `handovers`, `auditLogs`, `rateLimits`).

---

## 1. Firestore Collections

### 1.1 `rollNumberDirectory/{rollHmac}` (SERVER-ONLY)
Maps normalized student roll number (HMAC-SHA256 keyed by `INTERNAL_HMAC_SECRET`) to internal Firebase Auth identity.

| Field | Type | Notes |
| --- | --- | --- |
| `rollHmac` | `string` (doc ID) | Never store raw roll numbers in public docs |
| `uid` | `string` | Firebase Auth UID |
| `internalEmail` | `string` | Synthetic `<id>@students.lostlink.internal` |
| `status` | `'active' \| 'disabled' \| 'pending_otp' \| 'deleted'` | Mirrors account state |
| `createdAt` | `Timestamp` | Server timestamp |
| `updatedAt` | `Timestamp` | Server timestamp |

**Access:** Deny all client reads/writes. Firebase Admin SDK only.

---

### 1.2 `studentEligibility/{rollHmac}` (SERVER-ONLY)
Allow-list of authorized MMMUT student records imported or created by Admins.

| Field | Type | Notes |
| --- | --- | --- |
| `rollHmac` | `string` (doc ID) | HMAC of normalized roll number |
| `rollNumberMasked` | `string` | e.g., `2023***045` for admin review |
| `department` | `string` | e.g., `CSE`, `ECE`, `ME` |
| `batchYear` | `number` | e.g., `2023` |
| `eligible` | `boolean` | Must be `true` to register |
| `registeredUid` | `string \| null` | Set once activated |
| `phoneLast4` | `string \| null` | Masked reference only |
| `addedByUid` | `string` | Admin UID |
| `createdAt` | `Timestamp` | Server timestamp |

**Access:** Admin SDK only (surfaced via `/api/admin/students`).

---

### 1.3 `users/{uid}`
Account profile document. Role/permissions are **informational mirrors**; authorization ALWAYS checks Firebase Custom Claims + `status`.

| Field | Type | Notes |
| --- | --- | --- |
| `uid` | `string` (doc ID) | Firebase Auth UID |
| `role` | `'visitor' \| 'student' \| 'admin' \| 'super_admin'` | Server-managed only |
| `accountStatus` | `'active' \| 'pending_verification' \| 'pending_otp' \| 'disabled' \| 'deleted'` | Server-managed only |
| `displayName` | `string` | Safe display name |
| `email` | `string \| null` | Null/omitted for synthetic student email |
| `emailVerified` | `boolean` | Mirrored from Auth |
| `phoneE164` | `string \| null` | Stored privately; never public |
| `phoneVerified` | `boolean` | Mirrored from OTP flow |
| `studentMeta` | `{ rollHmac, rollMasked, department, batchYear } \| null` | Students only |
| `adminMeta` | `{ permissions: AdminPermission[], assignedBy, assignedAt } \| null` | Admins only |
| `notificationPrefs` | `{ inApp: boolean, push: boolean, email: boolean, matches: boolean, claims: boolean }` | User-editable subset |
| `fcmTokens` | `string[]` | Managed via `/api/users/fcm-token` (bounded max 5) |
| `strikeCount` | `number` | Suspicious/abuse strikes (server-only) |
| `createdAt` | `Timestamp` | Server timestamp |
| `updatedAt` | `Timestamp` | Server timestamp |
| `lastLoginAt` | `Timestamp \| null` | Server timestamp |

**Access:** User can read own doc (minus restricted server writes); Admins read via server API; all role/status/strike mutations via Admin SDK only.

---

### 1.4 `registrationRequests/{requestId}`
Pending student activation requests when a student is not pre-seeded or needs manual eligibility verification.

| Field | Type | Notes |
| --- | --- | --- |
| `rollHmac` | `string` | Normalized roll HMAC |
| `rollNumberMasked` | `string` | Masked display |
| `fullName` | `string` | Applicant name |
| `department` | `string` | Academic department |
| `batchYear` | `number` | Admission year |
| `phoneLast4` | `string` | Masked mobile |
| `evidencePath` | `string \| null` | Private Storage path (student ID verification, auto-deleted post-review) |
| `status` | `'pending' \| 'approved' \| 'rejected'` | Server-managed |
| `reviewedByUid` | `string \| null` | Admin UID |
| `reviewNote` | `string \| null` | Internal note |
| `createdAt` | `Timestamp` | |
| `reviewedAt` | `Timestamp \| null` | |

**Access:** Admin SDK only.

---

### 1.5 `itemsPublic/{itemId}`
Public-facing projection of lost and found reports. **Strictly PII-free.**

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` (doc ID) | Same ID as `itemsPrivate/{itemId}` |
| `kind` | `'lost' \| 'found'` | Report type |
| `name` | `string` | Short public title (3–100 chars) |
| `category` | `ItemCategory` | Controlled enum |
| `publicDescription` | `string` | Moderated, scrubbed of phone/roll/exact room |
| `photoUrls` | `ItemPhoto[]` | `{ url, storagePath, width, height, alt }` (sanitized thumbnails/images) |
| `campusLocationId` | `string` | FK to `campusLocations/{id}` |
| `locationLabel` | `string` | Approximate area (e.g., `Central Library`) |
| `approxGeo` | `{ lat: number, lng: number, radiusMeters: number }` | Zone centroid or fuzzed coordinates (30–60 m+) |
| `eventDate` | `string` | `YYYY-MM-DD` |
| `approxTimeSlot` | `'morning' \| 'afternoon' \| 'evening' \| 'night' \| 'unknown'` | Rounded window |
| `attributes` | `{ color?: string, brand?: string, material?: string }` | Non-identifying match traits |
| `keywords` | `string[]` | Lowercase normalized search tokens (max 30) |
| `status` | `'pending_review' \| 'approved' \| 'matched' \| 'claim_pending' \| 'handover_pending' \| 'claimed' \| 'returned' \| 'rejected' \| 'flagged' \| 'archived'` | Server-managed transitions |
| `isHighValue` | `boolean` | Controls extra fuzzing & stricter claim review |
| `createdAt` | `Timestamp` | |
| `updatedAt` | `Timestamp` | |
| `approvedAt` | `Timestamp \| null` | |

**Access:** Public read **only** when `status` in `['approved','matched','claim_pending','handover_pending','claimed','returned']`. Reporter & Admins read all statuses via server API. All writes server-side only (or tightly validated API).

---

### 1.6 `itemsPrivate/{itemId}` (STRICTLY PRIVATE)
Sensitive details paired 1:1 with `itemsPublic/{itemId}`.

| Field | Type | Notes |
| --- | --- | --- |
| `itemId` | `string` (doc ID) | Matches `itemsPublic/{itemId}` |
| `reporterUid` | `string` | Creator UID |
| `reporterRole` | `'student' \| 'visitor' \| 'admin' \| 'super_admin'` | At creation time |
| `exactGeo` | `{ lat: number, lng: number } \| null` | Optional exact pin; never exposed publicly |
| `identifyingDetails` | `string` | Hidden marks, contents, serial number |
| `verificationPrompts` | `string[]` | Questions claimants must answer |
| `custodyType` | `'with_finder' \| 'department_office' \| 'security_desk' \| 'lost_found_office' \| null` | For found items |
| `custodyLocationNote` | `string \| null` | Internal note |
| `contactPreference` | `'in_app' \| 'email' \| 'phone'` | Never exposed publicly |
| `eventTimeExact` | `string \| null` | `HH:mm` if supplied |
| `duplicateOfItemId` | `string \| null` | Flagged potential duplicate |
| `moderationNote` | `string \| null` | Admin review note |
| `reviewedByUid` | `string \| null` | Admin UID |
| `abuseReportCount` | `number` | Aggregated count |

**Access:** Deny all unauthenticated/other-user reads. Reporter (limited own-read) and Admin/Super Admin via Admin SDK.

---

### 1.7 `claims/{claimId}`
Ownership claim submitted against a found (or matched lost) report.

| Field | Type | Notes |
| --- | --- | --- |
| `itemId` | `string` | Target `itemsPublic/{id}` |
| `relatedLostItemId` | `string \| null` | Optional matched lost item |
| `claimantUid` | `string` | Submitter UID |
| `finderUid` | `string` | Cached from `itemsPrivate.reporterUid` |
| `answers` | `{ prompt: string, answer: string }[]` | Private ownership verification answers |
| `evidencePaths` | `string[]` | Private Storage evidence (e.g., purchase receipt, cropped photo) |
| `status` | `'submitted' \| 'under_review' \| 'needs_info' \| 'approved' \| 'rejected' \| 'handover_pending' \| 'completed' \| 'withdrawn' \| 'flagged'` | Server-managed |
| `suspicionScore` | `number` | 0–100 heuristic score |
| `suspicionSignals` | `SuspiciousClaimSignal[]` | Machine-readable flags |
| `reviewedByUid` | `string \| null` | Admin UID |
| `reviewNote` | `string \| null` | Admin note |
| `createdAt` | `Timestamp` | |
| `updatedAt` | `Timestamp` | |

**Subcollection `claims/{claimId}/messages/{messageId}`:** Moderated claim chat visible only to `claimantUid`, `finderUid`, and Admins (auto-redacts phone/email patterns until handover approval).

---

### 1.8 `handovers/{handoverId}`
Created when an Admin approves a claim. Holds private meeting details & dual-confirmation tokens.

| Field | Type | Notes |
| --- | --- | --- |
| `claimId` | `string` | FK to `claims/{id}` |
| `itemId` | `string` | FK to `itemsPublic/{id}` |
| `claimantUid` | `string` | Receiver |
| `custodianUid` | `string` | Finder or staffed desk admin |
| `meetingSpotLabel` | `string` | e.g., `Central Security Office, Main Gate` |
| `meetingGeo` | `{ lat: number, lng: number }` | Private; directions link shared only with participants |
| `scheduledWindowStart` | `Timestamp` | |
| `scheduledWindowEnd` | `Timestamp` | |
| `verificationCodeHash` | `string` | Hashed short handover OTP/QR nonce |
| `claimantConfirmedAt` | `Timestamp \| null` | |
| `custodianConfirmedAt` | `Timestamp \| null` | |
| `adminWitnessUid` | `string \| null` | Optional desk witness |
| `status` | `'scheduled' \| 'awaiting_confirmation' \| 'completed' \| 'cancelled' \| 'disputed'` | |

---

### 1.9 `matches/{matchId}`
Rule-based suggested matches between one `lost` item and one `found` item.

| Field | Type | Notes |
| --- | --- | --- |
| `lostItemId` | `string` | |
| `foundItemId` | `string` | |
| `score` | `number` | 0–100 |
| `confidence` | `'low' \| 'medium' \| 'high'` | |
| `breakdown` | `{ category, name, description, location, date, attributes }` | Per-signal scores |
| `explanations` | `string[]` | Human-readable non-private reasons |
| `engineVersion` | `string` | e.g., `rule-v1` |
| `status` | `'suggested' \| 'dismissed' \| 'claim_started' \| 'confirmed'` | Never auto-confirmed |
| `createdAt` | `Timestamp` | |

---

### 1.10 `abuseReports/{reportId}`
User-submitted reports for spam, fake listings, harassment, doxxing, or suspicious claims.

Fields: `targetType` (`item` | `claim` | `user` | `message`), `targetId`, `reporterUid`, `reason`, `details`, `status` (`open` | `triaging` | `resolved` | `dismissed`), `handledByUid`, `resolutionNote`, `createdAt`, `resolvedAt`.

---

### 1.11 `notifications/{notificationId}`
Per-user notification feed.

Fields: `recipientUid`, `type`, `title`, `body`, `actionUrl`, `read` (`boolean`), `channels` (`['in_app','push']`), `entityRef`, `createdAt`, `readAt`.

---

### 1.12 `auditLogs/{logId}` (APPEND-ONLY, SUPER ADMIN READ)
Immutable log for all privileged, auth-sensitive, and moderation actions.

Fields: `actorUid`, `actorRole`, `action`, `severity` (`info` | `warning` | `critical`), `targetType`, `targetId`, `ipHash`, `userAgentSummary`, `diffSummary` (redacted — never secrets/passwords/full OTPs), `requestId`, `createdAt`.

**Access:** Write via Admin SDK only; NO update or delete allowed by any role or rule. Read via Super Admin API only.

---

### 1.13 `campusLocations/{locationId}`
Configurable MMMUT Gorakhpur campus zones & staffed handover desks.

Fields: `name`, `shortCode`, `kind` (`academic` | `library` | `hostel` | `gate` | `dining` | `sports` | `security` | `admin` | `other`), `center` (`{ lat, lng }`), `publicRadiusMeters`, `isStaffedHandoverSpot` (`boolean`), `isSensitiveZone` (`boolean` — e.g., hostels force larger public fuzz radius), `polygon` (optional GeoJSON coordinates), `model3dUrl` (optional future custom building glTF/marker), `active` (`boolean`).

---

### 1.14 `rateLimits/{bucketKey}` (SERVER-ONLY)
Fallback fixed/sliding window counters when Upstash Redis is not configured. Includes TTL field `expiresAt` for automatic Firestore TTL cleanup.

---

## 2. Planned Composite Indexes (`firestore.indexes.json`)

| Collection | Fields | Purpose |
| --- | --- | --- |
| `itemsPublic` | `status ASC`, `kind ASC`, `eventDate DESC` | Explore feed sorted by newest |
| `itemsPublic` | `status ASC`, `category ASC`, `eventDate DESC` | Category filter |
| `itemsPublic` | `status ASC`, `campusLocationId ASC`, `eventDate DESC` | Location filter |
| `itemsPublic` | `status ASC`, `keywords ARRAY_CONTAINS`, `eventDate DESC` | Keyword search |
| `claims` | `claimantUid ASC`, `createdAt DESC` | User claim history |
| `claims` | `itemId ASC`, `status ASC`, `createdAt DESC` | Admin claim queue |
| `matches` | `lostItemId ASC`, `score DESC` | Suggestions for lost item |
| `matches` | `foundItemId ASC`, `score DESC` | Suggestions for found item |
| `notifications` | `recipientUid ASC`, `read ASC`, `createdAt DESC` | Unread inbox |
| `auditLogs` | `actorRole ASC`, `createdAt DESC` | Super Admin filter |
| `auditLogs` | `action ASC`, `createdAt DESC` | Action filter |
| `abuseReports` | `status ASC`, `createdAt DESC` | Moderation queue |

---

## 3. Firebase Cloud Storage Layout

```text
/public/items/{itemId}/{uuid}.{webp|jpg|png}       # Max 5 MB; verified MIME & magic bytes; stripped EXIF
/private/claims/{claimId}/{uuid}.{webp|jpg|png|pdf} # Max 5 MB; claimant + finder? (NO: claimant + admins only!)
/private/registrations/{requestId}/{uuid}.{jpg|png|pdf} # Max 5 MB; applicant upload, Admin read, TTL purge
```

Rules enforce strict file size caps, MIME allow-lists, EXIF stripping via Cloud Function/sharp on upload, and deny listing directories.
