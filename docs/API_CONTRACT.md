# LostLink — API Contract (Next.js App Router)

All backend endpoints live under `/api/**`, accept/return `application/json` (except multipart uploads handled via signed/direct Storage flow), validate input with **Zod**, and return a uniform envelope defined in `src/types/common.ts`.

---

## 1. Standard Response Envelope

```ts
// Success
{ "ok": true, "data": T, "requestId": "req_...", "meta"?: { "nextCursor"?: string, "total"?: number } }

// Error
{ "ok": false, "error": { "code": ErrorCode, "message": string, "details"?: Record<string, string[]> }, "requestId": "req_..." }
```

### Standard Error Codes
`BAD_REQUEST` (400), `VALIDATION_ERROR` (422), `UNAUTHENTICATED` (401), `INVALID_CREDENTIALS` (401), `OTP_REQUIRED` (403), `EMAIL_NOT_VERIFIED` (403), `FORBIDDEN` (403), `ACCOUNT_DISABLED` (403), `NOT_FOUND` (404), `CONFLICT` (409), `DUPLICATE_DETECTED` (409), `RATE_LIMITED` (429), `UPLOAD_INVALID` (400), `INTERNAL_ERROR` (500).

### Security Headers Required on Mutating Calls
- HTTP-only session cookie `lostlink_session` (or `Authorization: Bearer <firebaseIdToken>` for API testing)
- `X-Firebase-AppCheck: <token>` (enforced in production when configured)
- `Origin` / CSRF same-origin validation on cookie-authenticated mutations

---

## 2. Authentication & Session (`/api/auth/**`) — Owner: `feature/backend-core`

| Method & Path | Auth | Rate Limit | Request / Response Summary |
| --- | --- | --- | --- |
| `POST /api/auth/student/login` | Public | 5/min/IP + 5/15m/roll | `{ rollNumber, password }` → normalizes roll, checks `rollNumberDirectory`, verifies via Identity Toolkit, returns `{ user, requiresOtp, otpChallengeId?, customToken? }` + sets cookie if OTP complete |
| `POST /api/auth/student/register-request` | Public | 3/hr/IP | `{ rollNumber, fullName, department, batchYear, phoneE164, password, evidencePath? }` → validates eligibility or queues `registrationRequests` (never auto-grants role) |
| `POST /api/auth/visitor/register` | Public | 3/hr/IP | `{ email, password, displayName }` → creates Firebase Auth user, sets `{ role: 'visitor' }`, triggers email verification |
| `POST /api/auth/session` | Public (ID token) | 10/min/IP | `{ idToken }` → verifies token, enforces email/OTP status, mints HTTP-only session cookie (`visitor`/`student`/`admin`/`super_admin`) |
| `POST /api/auth/otp/send` | Session / Challenge | 3/15m/user | `{ challengeId?, phoneE164? }` → initiates OTP challenge (Firebase Phone Auth or SMS provider) |
| `POST /api/auth/otp/verify` | Session / Challenge | 5/15m/user | `{ challengeId, phoneIdToken?, code? }` → marks `phoneVerified`, updates custom claims, mints session cookie |
| `POST /api/auth/recovery/request` | Public | 3/hr/IP | `{ accountType: 'student' \| 'visitor', identifier }` → always returns generic `200` (prevents enumeration) |
| `POST /api/auth/recovery/confirm` | Public (OTP token) | 5/15m/IP | `{ recoveryToken, phoneIdToken?, newPassword }` → updates password via Admin SDK, revokes refresh tokens |
| `POST /api/auth/logout` | Any | 30/min | Revokes refresh tokens (optional query `allDevices=true`) & clears session cookie |
| `GET /api/auth/me` | Session | 60/min | Returns safe `UserProfile` + claims summary (no raw roll, no internal email) |

---

## 3. Users, Notifications & Uploads — Owner: `feature/backend-core`

| Method & Path | Auth | Summary |
| --- | --- | --- |
| `GET /api/users/me` | Any | Full own profile (safe fields) |
| `PATCH /api/users/me` | Any | Update `displayName` and `notificationPrefs` only (strips `role`, `status`, `permissions`) |
| `POST /api/users/fcm-token` | Any | Register/remove FCM web push token (max 5 per user) |
| `GET /api/notifications` | Any | Paginated notifications (`?unreadOnly=true&cursor=...`) |
| `PATCH /api/notifications/[id]/read` | Owner | Mark notification read |
| `POST /api/uploads/prepare` | Verified user | `{ purpose: 'item_photo' \| 'claim_evidence' \| 'registration_id', contentType, sizeBytes }` → validates MIME/size, returns sanctioned Storage path & upload constraints |
| `POST /api/uploads/finalize` | Verified user | Verifies uploaded object magic bytes/size, registers clean metadata |

---

## 4. Admin & Super Admin (`/api/admin/**`, `/api/superadmin/**`) — Owner: `feature/backend-core`

| Method & Path | Required Role / Permission | Summary |
| --- | --- | --- |
| `GET /api/admin/users` | `admin` (`users:read`) | Paginated user list with role/status filters |
| `POST /api/admin/students` | `admin` (`users:manage_students`) | Create pre-authorized eligible student record + optional initial account (logged) |
| `PATCH /api/admin/users/[uid]/status` | `admin` (`users:disable`) | Enable/disable account + revoke refresh tokens (logged; cannot disable `super_admin`) |
| `DELETE /api/admin/users/[uid]` | `admin` (`users:delete`) | Soft-delete (or permitted purge) non-admin account (logged) |
| `GET /api/admin/registration-requests` | `admin` (`registrations:review`) | List pending student requests |
| `POST /api/admin/registration-requests/[id]/review` | `admin` (`registrations:review`) | `{ decision: 'approve' \| 'reject', note? }` → activates eligibility/account & logs |
| `GET /api/admin/items/queue` | `admin` (`items:moderate`) | Pending & flagged items with paired `itemsPrivate` fields |
| `POST /api/admin/items/[id]/moderate` | `admin` (`items:moderate`) | `{ decision: 'approve' \| 'reject' \| 'flag' \| 'archive', note? }` → triggers matching on approve |
| `GET /api/admin/claims/queue` | `admin` (`claims:review`) | Claims with suspicion scores & private answers |
| `POST /api/admin/claims/[id]/decision` | `admin` (`claims:review`) | `{ decision: 'approve' \| 'reject' \| 'needs_info', note?, handover?: {...} }` → creates `handovers` record on approve |
| `GET /api/admin/abuse-reports` | `admin` (`abuse:manage`) | Moderation queue |
| `POST /api/admin/abuse-reports/[id]/resolve` | `admin` (`abuse:manage`) | Resolve/dismiss abuse report & optional strike |
| `GET /api/superadmin/admins` | `super_admin` | List all admins & permission sets |
| `POST /api/superadmin/admins` | `super_admin` | Grant Admin role + permission set (`setCustomUserClaims`, audited) |
| `PATCH /api/superadmin/admins/[uid]` | `super_admin` | Update Admin permissions (revokes tokens so claims refresh, audited) |
| `DELETE /api/superadmin/admins/[uid]` | `super_admin` | Revoke Admin privileges (cannot self-revoke last Super Admin, audited) |
| `GET /api/superadmin/audit-logs` | `super_admin` (or `/api/audit`) | Filterable, paginated immutable audit log stream |

---

## 5. Lost & Found Workflows (`/api/items/**`, `/api/claims/**`, `/api/matches/**`, `/api/abuse-reports/**`) — Owner: `feature/lost-found-workflows`

> Implementations call server repositories (`src/lib/firebase/repositories/`) and auth/security middleware (`src/server/auth/`, `src/server/security/`).

| Method & Path | Auth | Summary |
| --- | --- | --- |
| `GET /api/items` | Public | Query `itemsPublic` only (`q`, `kind`, `category`, `locationId`, `from`, `to`, `sort`, `cursor`, `limit<=50`). NEVER returns `itemsPrivate`. |
| `POST /api/items` | Verified user | Create lost/found report (splits public/private in transaction, runs duplicate pre-check, sets `pending_review`) |
| `POST /api/items/duplicate-check` | Verified user | Returns possible duplicate public items (title/category/location/date) before submit |
| `GET /api/items/[id]` | Public (approved) / Reporter / Admin | Returns `PublicItemReport`; attaches `privateDetails` **only** for reporter or Admin |
| `PATCH /api/items/[id]` | Reporter / Admin | Edit allowed fields (edits to approved items revert to `pending_review` if material) |
| `DELETE /api/items/[id]` | Reporter (if unclaimed) / Admin | Archive/withdraw item report |
| `GET /api/matches/[itemId]` | Reporter / Admin | Rule-based `MatchCandidate[]` with confidence & non-private explanations |
| `POST /api/matches/[matchId]/dismiss` | Reporter | Dismiss a suggestion (updates `status: 'dismissed'`) |
| `POST /api/claims` | Verified user | Submit claim with private ownership answers & optional evidence paths; computes suspicious claim signals |
| `GET /api/claims` | Verified user | Own submitted claims (or claims on own found items, stripped of other users' private proof) |
| `GET /api/claims/[id]` | Claimant / Finder (limited) / Admin | Claim detail; private answers & suspicion scores visible strictly to claimant (own) & Admins |
| `GET /api/claims/[id]/messages` | Participant / Admin | Paginated claim chat messages |
| `POST /api/claims/[id]/messages` | Participant / Admin | Post message (redacts phone/email patterns pre-approval) |
| `POST /api/claims/[id]/withdraw` | Claimant | Withdraw open claim |
| `GET /api/claims/[id]/handover` | Participant / Admin | Meeting desk label, private coordinates, directions URL, time window (only after approval) |
| `POST /api/claims/[id]/handover/confirm` | Participant / Admin | Confirm handover with verification code hash; marks item `returned` once both sides confirm |
| `POST /api/abuse-reports` | Verified user | Submit abuse report against `item`, `claim`, `user`, or `message` (rate-limited: 5/hr/user) |

---

## 6. Campus & Health Endpoints

| Method & Path | Auth | Summary |
| --- | --- | --- |
| `GET /api/campus/locations` | Public | Approved MMMUT campus zones & staffed desks (no private coordinates) |
| `GET /api/health` | Public | `{ status: 'ok', version, timestamp }` (no internal config or secrets) |
