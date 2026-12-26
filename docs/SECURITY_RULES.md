# LostLink — Security & Rules Blueprint

This document defines the security model, role-based access matrix, Firestore & Storage rules blueprint, and verification checklist for **Phase 7**.

---

## 1. Threat Model & Mitigations

| Threat | Mitigation |
| --- | --- |
| Client spoofs `role: "admin"` or `super_admin` | Custom Claims assigned **only** via Admin SDK; clients cannot write `role`, `accountStatus`, `adminMeta`, or `strikeCount`. |
| Roll-number enumeration via login/recovery | HMAC-keyed `rollNumberDirectory` is server-only; generic `INVALID_CREDENTIALS` error and uniform `200` on recovery requests; strict rate limits. |
| Plaintext or weak password handling | Zero passwords stored in Firestore; delegated entirely to Firebase Auth (scrypt) via server-side Identity Toolkit call. |
| PII/location leakage on public listings | Split `itemsPublic` / `itemsPrivate`; host-room/valuable fuzzing (30–60 m+); strip EXIF metadata from images; regex-warn on phone/roll/email in public description. |
| Fake / mass ownership claims | Rate limiting + OTP verification + suspicious claim detection (velocity spikes, recycled answers, mismatched attributes, repeated rejections, new account claiming high-value item). |
| Malicious file uploads | Allow-listed MIME (`image/jpeg`, `image/png`, `image/webp`; PDF only for private evidence/ID), max 5 MB, server magic-byte check, randomized UUID names, never served from app origin as HTML/SVG. |
| Stolen session token / CSRF | `HttpOnly`, `Secure`, `SameSite=Lax` session cookies + same-origin check on mutations + Firebase App Check + `revokeRefreshTokens` on disable/password reset/privilege change. |
| Admin abuse / untraceable actions | Append-only `auditLogs` readable only by `super_admin`; admins cannot delete logs or modify other admins/super admins. |
| Maps/Firebase API key abuse | HTTP referrer restrictions, API scope restrictions, separate server-only credentials never prefixed `NEXT_PUBLIC_`. |

---

## 2. Custom Claims Schema

Max payload kept small (< 1000 bytes, Firebase limit):

```json
{
  "role": "visitor | student | admin | super_admin",
  "verified": true,
  "phoneVerified": true,
  "permissions": ["items:moderate", "claims:review"]
}
```

### Granular Admin Permissions (`AdminPermission`)
- `users:read`
- `users:manage_students`
- `users:disable`
- `users:delete`
- `registrations:review`
- `items:moderate`
- `claims:review`
- `abuse:manage`

`super_admin` implicitly holds all permissions plus exclusive access to `admins:manage` and `audit:read`.

---

## 3. RBAC Matrix

| Action | Unauth | Visitor (verified) | Student (OTP verified) | Admin (with perm) | Super Admin |
| --- | :---: | :---: | :---: | :---: | :---: |
| Browse approved `itemsPublic` | Yes | Yes | Yes | Yes | Yes |
| Read `campusLocations` | Yes | Yes | Yes | Yes | Yes |
| Report lost/found item | No | Yes (reviewed) | Yes (reviewed) | Yes | Yes |
| Read `itemsPrivate` | No | Own only | Own only | Yes | Yes |
| Submit claim | No | Yes | Yes | Yes | Yes |
| Read other users' claims | No | No | No | Yes (`claims:review`) | Yes |
| Moderate items / claims / abuse | No | No | No | Yes (scoped perm) | Yes |
| Manage students / disable users | No | No | No | Yes (scoped perm) | Yes |
| Create/revoke Admins & perms | No | No | No | No | Yes |
| Read `auditLogs` | No | No | No | No | Yes |
| Modify/delete `auditLogs` | No | No | No | No | **No** |

---

## 4. Firestore Security Rules Blueprint (`firestore.rules`)

Default deny-all posture; backend mutations flow through Admin SDK API routes wherever cross-collection atomicity, rate limiting, or audit logging is required.

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() { return request.auth != null; }
    function role() { return isSignedIn() ? request.auth.token.role : null; }
    function isAdmin() { return role() in ['admin', 'super_admin']; }
    function isSuperAdmin() { return role() == 'super_admin'; }
    function isVerifiedUser() {
      return isSignedIn() && (
        (role() == 'visitor' && request.auth.token.email_verified == true) ||
        (role() == 'student' && request.auth.token.phoneVerified == true) ||
        isAdmin()
      );
    }

    // Server-only collections (never exposed to client SDK)
    match /rollNumberDirectory/{doc} { allow read, write: if false; }
    match /studentEligibility/{doc} { allow read, write: if false; }
    match /registrationRequests/{doc} { allow read, write: if false; }
    match /rateLimits/{doc} { allow read, write: if false; }

    // User profile: read own doc; update safe notification prefs only via API
    match /users/{uid} {
      allow read: if isSignedIn() && (request.auth.uid == uid || isAdmin());
      allow write: if false; // Server-side API only to guarantee claim/field integrity
    }

    // Public item projections: read approved/lifecycle-public items only
    match /itemsPublic/{itemId} {
      allow read: if resource.data.status in [
        'approved', 'matched', 'claim_pending', 'handover_pending', 'claimed', 'returned'
      ] || isAdmin();
      allow write: if false; // Written atomically with itemsPrivate by API
    }

    // Private item details: reporter (own read) or admin only
    match /itemsPrivate/{itemId} {
      allow read: if isSignedIn() && (resource.data.reporterUid == request.auth.uid || isAdmin());
      allow write: if false;
    }

    // Claims, messages, handovers: server API only for writes; strictly scoped reads
    match /claims/{claimId} {
      allow read: if isSignedIn() && (resource.data.claimantUid == request.auth.uid || isAdmin());
      allow write: if false;
      match /messages/{msgId} {
        allow read: if isSignedIn() && (
          get(/databases/$(database)/documents/claims/$(claimId)).data.claimantUid == request.auth.uid ||
          get(/databases/$(database)/documents/claims/$(claimId)).data.finderUid == request.auth.uid ||
          isAdmin()
        );
        allow write: if false;
      }
    }

    match /handovers/{handoverId} {
      allow read: if isSignedIn() && (
        resource.data.claimantUid == request.auth.uid ||
        resource.data.custodianUid == request.auth.uid ||
        isAdmin()
      );
      allow write: if false;
    }

    match /matches/{matchId} { allow read: if isAdmin(); allow write: if false; }
    match /abuseReports/{reportId} { allow read: if isAdmin(); allow write: if false; }

    match /notifications/{notifId} {
      allow read: if isSignedIn() && resource.data.recipientUid == request.auth.uid;
      allow write: if false;
    }

    match /campusLocations/{locId} {
      allow read: if true;
      allow write: if false;
    }

    match /auditLogs/{logId} {
      allow read: if isSuperAdmin();
      allow create, update, delete: if false; // Immutable; Admin SDK append only
    }

    // Default deny
    match /{document=**} { allow read, write: if false; }
  }
}
```

---

## 5. Storage Security Rules Blueprint (`storage.rules`)

- **`/public/items/{itemId}/{fileName}`**:
  - Public `read` (served via download tokens / approved listing URLs only).
  - `write`: authenticated verified user, `request.resource.size < 5 * 1024 * 1024`, `contentType.matches('image/(jpeg|png|webp)')`, SVG explicitly denied, filename matches safe UUID pattern.
- **`/private/claims/{claimId}/{fileName}`**:
  - `read`: claimant or Admin only (never public, never finder).
  - `write`: verified user, `< 5 MB`, `image/(jpeg|png|webp)` or `application/pdf`.
- **`/private/registrations/{requestId}/{fileName}`**:
  - `read`: Admin only.
  - `write`: bounded upload window, `< 5 MB`, `image/(jpeg|png)` or `application/pdf`.
- No directory listing; default deny everywhere else.

---

## 6. Suspicious Claim Detection Heuristics

Computed server-side on `POST /api/claims`:
1. Account age < 24 hours claiming `isHighValue === true` item (+25).
2. ≥ 3 rejected claims in the last 30 days (+30).
3. Claim submitted within 60 seconds of item publication on high-value item (+15).
4. Duplicate/near-identical answer text copied across unrelated claims (+25).
5. Existing open `abuseReports` or `strikeCount > 0` (+20 per strike, capped).
6. Score ≥ 40 → `status: 'flagged'` + highlighted in Admin claim queue (never silently approved).

---

## 7. Security Test Matrix (Phase 7 / Phase 10)

Emulator tests (`@firebase/rules-unit-testing`) will verify:
- Unauthenticated cannot read `itemsPrivate`, `users`, `claims`, `handovers`, `auditLogs`, `rollNumberDirectory`.
- Student A cannot read Student B's `users`, `notifications`, `claims`, or `itemsPrivate`.
- Client cannot write `role`, `accountStatus`, `itemsPublic`, or `auditLogs`.
- Admin cannot read/modify `auditLogs` or delete them.
- Oversized (> 5 MB) or SVG/HTML uploads rejected by `storage.rules`.
- Expired/revoked session cookies rejected by protected API routes.
