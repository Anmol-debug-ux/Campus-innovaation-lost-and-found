# LostLink — System Architecture

## 1. Purpose & Context

**LostLink** is a campus lost-and-found platform for **Madan Mohan Malaviya University of Technology (MMMUT), Gorakhpur, Uttar Pradesh, India** (`26.7306° N, 83.4333° E`, configurable via environment variables).

It is designed around four principles:
1. **Strict privacy by separation:** Public item listings never contain PII, contact numbers, roll numbers, hidden ownership answers, or exact coordinates of valuables/private residences.
2. **Server-verified authorization:** Roles (`visitor`, `student`, `admin`, `super_admin`) and granular admin permissions live exclusively in server-assigned Firebase Custom Claims and are cross-checked against Firestore user status and Security Rules.
3. **Contract-first parallel development:** Shared TypeScript contracts (`src/types/`) and API contracts (`docs/API_CONTRACT.md`) decouple `feature/backend-core` from `feature/lost-found-workflows`.
4. **Honest, resilient campus UX:** 2D/satellite Google Maps works reliably in India without assuming photorealistic 3D buildings exist; rule-based explainable matching runs deterministically without claiming automatic identity certainty.

---

## 2. High-Level Architecture

```mermaid
flowchart TB
    subgraph Client["Browser Client (Next.js 15 App Router + Tailwind)"]
        UI["UI Pages & Components"]
        FBClient["Firebase Client SDK (Auth, Storage, FCM, App Check)"]
        GMaps["Google Maps JS API (2D/Satellite + optional 3D)"]
    end

    subgraph Edge["Vercel Platform"]
        MW["Next.js Middleware (Route Guards & Security Headers)"]
        API["Next.js Route Handlers (/api/**)"]
    end

    subgraph Firebase["Google Firebase (Dedicated LostLink Project, asia-south1)"]
        Auth["Firebase Auth + Custom Claims + Phone OTP"]
        IdToolkit["Identity Toolkit REST (Server-side Password Check)"]
        FS["Cloud Firestore (Public / Private Collections)"]
        Storage["Cloud Storage (Validated Images & Evidence)"]
        CF["Cloud Functions v2 (Triggers, Scheduled Jobs, Cleanup)"]
        FCM["Firebase Cloud Messaging"]
        AppCheck["Firebase App Check"]
    end

    UI --> MW --> API
    UI --> FBClient
    UI --> GMaps
    FBClient --> AppCheck
    FBClient --> Storage
    FBClient --> FCM
    API --> Auth
    API --> IdToolkit
    API --> FS
    API --> Storage
    API --> FCM
    FS --> CF
    CF --> FCM
    CF --> FS
```

---

## 3. Directory Structure

```text
Campus-innovaation-lost-and-found/
├── .github/
│   ├── CODEOWNERS
│   └── pull_request_template.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── API_CONTRACT.md
│   ├── SECURITY_RULES.md
│   ├── TEAM_WORKFLOW.md
│   ├── DEPLOYMENT.md
│   └── FRONTEND_AUDIT.md
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                       # Public landing page
│   │   ├── globals.css
│   │   ├── explore/                       # Public search & filter (teammate)
│   │   ├── item/[id]/                     # Public item detail + claim entry (teammate)
│   │   ├── report/[type]/                 # Lost / found report form (teammate)
│   │   ├── claims/                        # Claim & handover tracking (teammate)
│   │   ├── login/[role]/                  # Role login flows (owner)
│   │   ├── register/                      # Student request & visitor signup (owner)
│   │   ├── dashboard/                     # User dashboard, profile, notifications (owner)
│   │   ├── admin/                         # Admin panel (owner)
│   │   ├── superadmin/                    # Super Admin panel (owner)
│   │   └── api/
│   │       ├── health/                    # Public liveness check
│   │       ├── campus/locations/          # Approved approximate campus landmarks
│   │       ├── auth/                      # Owner: student/visitor/admin auth, OTP, recovery, logout
│   │       ├── users/                     # Owner: profile, preferences, FCM tokens
│   │       ├── admin/                     # Owner: user mgmt, registration requests, claim review
│   │       ├── superadmin/                # Owner: admin CRUD, permissions, audit log viewer
│   │       ├── uploads/                   # Owner: signed upload policy & metadata validation
│   │       ├── notifications/             # Owner: inbox & read markers
│   │       ├── audit/                     # Owner: audit read (Super Admin)
│   │       ├── items/                     # Teammate: lost/found CRUD, duplicate check, search
│   │       ├── claims/                    # Teammate: claim submission, messages, handover
│   │       ├── matches/                   # Teammate: match retrieval & feedback
│   │       └── abuse-reports/             # Teammate: abuse reporting
│   ├── components/
│   │   ├── ui/                            # Design-system primitives (Nav, Badge, Button, etc.)
│   │   ├── auth/                          # Owner: login/OTP/session guard components
│   │   ├── admin/                         # Owner: admin tables, audit viewer
│   │   ├── items/                         # Teammate: ItemCard, ItemFilters, ItemDetail
│   │   ├── claims/                        # Teammate: ClaimForm, ClaimChat, HandoverPanel
│   │   ├── map/                           # Teammate: CampusMap (Google Maps + fallback)
│   │   └── reports/                       # Teammate: ReportForm, PhotoUploader, DuplicateModal
│   ├── config/                            # Owner: campus config, env validation (Zod), constants
│   ├── lib/
│   │   ├── firebase/                      # Owner: client SDK, admin SDK, repositories
│   │   ├── validation/                    # Shared Zod schemas
│   │   └── workflows/                     # Teammate: client workflow state helpers
│   ├── server/
│   │   ├── auth/                          # Owner: session cookie, claims, roll-number auth, OTP
│   │   ├── security/                      # Owner: App Check verifier, rate limiter, upload checks
│   │   ├── matching/                      # Owner: rule-based explainable matching engine
│   │   ├── audit/                         # Owner: immutable audit log writer
│   │   └── services/                      # Owner: notification & duplicate detection services
│   ├── types/                             # Shared TypeScript contracts (contract-first)
│   └── middleware.ts                      # Owner: security headers & optimistic route redirects
├── functions/                             # Firebase Cloud Functions v2 (triggers & jobs)
├── tests/
│   ├── auth/                              # Auth, roll normalization, OTP, claims tests
│   ├── security/                          # Firestore/Storage rules emulator tests
│   └── workflows/                         # Item, claim, match, handover tests
├── firebase.json
├── firestore.rules
├── firestore.indexes.json
├── storage.rules
└── next.config.ts
```

---

## 4. Roll-Number Authentication Flow (Students)

Firebase Email/Password Auth does not accept arbitrary usernames directly. LostLink avoids storing ANY password hash in Firestore by mapping each eligible student roll number to a **private synthetic internal email** (`<hmac-or-id>@students.lostlink.internal`) known only to the server.

```mermaid
sequenceDiagram
    participant S as Student Browser
    participant API as Next.js /api/auth/student/login
    participant RL as Rate Limiter & App Check
    participant FS as Firestore (Admin SDK)
    participant IdT as Firebase Identity Toolkit
    participant Auth as Firebase Admin Auth

    S->>API: POST { rollNumber, password, appCheckToken }
    API->>RL: Verify App Check + check IP & roll HMAC bucket
    RL-->>API: Allowed
    API->>API: Normalize rollNumber (trim, uppercase, validate regex)
    API->>FS: Read rollNumberDirectory/{hmac(rollNumber)} (server-only)
    FS-->>API: { uid, internalEmail, status, phoneVerified }
    Note over API: If missing/disabled, return generic 401 (no enumeration)
    API->>IdT: POST accounts:signInWithPassword (internalEmail, password)
    IdT-->>API: Verified idToken (Firebase handles scrypt hashing & salting)
    API->>Auth: Verify user not disabled + check custom claims
    alt Phone OTP not yet verified for session / first login
        API-->>S: { requiresOtp: true, otpChallengeId }
        S->>API: POST /api/auth/otp/verify { otpChallengeId, code / phoneIdToken }
        API->>Auth: Confirm OTP / link verified phone + update claims
    end
    API->>Auth: createSessionCookie(idToken, expiresIn) + createCustomToken(uid)
    API-->>S: Set HTTP-only Secure SameSite=Lax cookie + return safe UserProfile
```

### Key Properties
- **Zero plaintext or custom-hashed passwords** stored in Firestore or logs.
- **Normalization:** `trim().toUpperCase()`, collapse spaces/hyphens only per configured `STUDENT_ROLL_NUMBER_REGEX`.
- **Enumeration resistance:** Identical error message (`INVALID_CREDENTIALS`) and normalized timing path for unknown roll numbers, wrong passwords, or ineligible records.
- **Eligibility validation:** Only pre-authorized records in `studentEligibility` (created via Admin import/portal) or approved `registrationRequests` can activate a student account.
- **Mobile OTP verification:** Required for student activation, sensitive claims/handover confirmations, and account recovery. Supports Firebase Phone Auth (client-verified phone credential exchanged server-side) or a pluggable SMS OTP provider.
- **Account recovery:** Never exposes whether a roll number exists. Dispatches OTP to the verified phone on file (or Admin-assisted reset logged to `auditLogs`). Password updates execute via `adminAuth.updateUser(uid, { password })` followed by `revokeRefreshTokens(uid)`.

### Visitor, Admin & Super Admin Authentication
- **Visitors:** Standard Firebase Email/Password auth + mandatory `emailVerified === true` check before posting reports or submitting claims. Custom claim `{ role: 'visitor' }` assigned server-side via registration endpoint/trigger.
- **Admins & Super Admins:** Email/Password auth (MFA recommended/enforced for privileged roles). Accounts can ONLY be promoted via Super Admin server endpoint (`POST /api/superadmin/admins`) which calls `adminAuth.setCustomUserClaims`, writes `users/{uid}`, and logs an immutable `auditLogs` entry.

---

## 5. Public vs. Private Data Split

Every item report is split at write time across two Firestore collections inside a single batch/transaction:

| Collection | Readable By | Contents |
| --- | --- | --- |
| `itemsPublic/{itemId}` | Authenticated users & approved public listings (status `approved`/`matched`/`claimed`/`returned`) | Title, category, public description, **sanitized** photo URLs, campus zone label, **fuzzed/approximate** coordinates, date/time window, lifecycle status |
| `itemsPrivate/{itemId}` | Reporter, assigned/approved Admin, Super Admin (NEVER public) | Hidden identifying marks, serial numbers, verification questions, exact coordinates (if sensitive), custody details, reporter UID/contact preference, raw moderation flags |

When an item reaches **handover_pending** (Admin-approved claim), only the **meeting spot & time window** are copied into `handovers/{handoverId}` readable strictly by the claimant, finder/custodian, and Admins.

---

## 6. Rule-Based Matching Engine

Located in `src/server/matching/engine.ts` (triggered server-side when a report is approved or requested via `/api/matches/[itemId]`):

| Signal | Default Weight | Method |
| --- | --- | --- |
| Category exact match | 0.25 | Must match (or compatible category group) |
| Item name similarity | 0.20 | Normalized token Jaccard + trigram overlap |
| Description similarity | 0.20 | Stopword-filtered keyword TF/Jaccard overlap |
| Location proximity | 0.15 | Haversine distance between zone centers (decays over 50 m–1500 m) |
| Date difference | 0.10 | Temporal proximity (found date ≥ lost date − grace window) |
| Distinguishing attributes | 0.10 | Color, brand, material tokens (matched without leaking private marks!) |

Output includes:
- `score` (`0`–`100`)
- `confidence` (`low` | `medium` | `high`)
- `explanation[]`: human-readable reasons (e.g., `"Same category: Electronics"`, `"Reported ~180 m apart near CSE Department"`, `"Found 2 days after lost date"`)
- **Explicit safety rule:** Never auto-merges or auto-declares two reports identical; never reveals private identifying text inside match explanations.

Optional future enhancement: pluggable AI embedding similarity gated behind `ENABLE_AI_MATCHING=false`.

---

## 7. Google Maps & 3D Campus Strategy (MMMUT Gorakhpur)

- **Default center:** Configurable `NEXT_PUBLIC_CAMPUS_LAT=26.7306`, `NEXT_PUBLIC_CAMPUS_LNG=83.4333`, zoom `16`.
- **No blind 3D assumption:** Google photorealistic 3D tiles / high-detail 3D buildings may have limited or absent coverage in Gorakhpur, India.
- **Layered rendering strategy:**
  1. **Base reliable mode (default):** 2D roadmap + Satellite/Hybrid toggle with Google Maps JavaScript API Advanced Markers (`lost` amber/red pin, `found` cyan/blue pin, `staffed desk` shield marker).
  2. **Enhanced mode (feature-flagged):** Vector map with `tilt` & `heading` + optional `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` when supported by the browser/WebGL and region.
  3. **Custom campus overlay layer:** Configurable GeoJSON/polygon footprints and custom labeled building markers from `campusLocations` (Academic Block, Central Library, CSE Department, Hostels, Cafeteria, Main Gate, Sports Ground, Security Office).
  4. **Graceful offline/missing-key fallback:** Clean interactive campus zone selector grid (evolved from `lostlink-frontend`'s `MapView`) when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is absent in local dev or blocked.
- **Privacy rule:** Public pins snap to campus zone centroids or apply deterministic 30–60 m jitter for valuables and residential hostel rooms. Directions links (`https://www.google.com/maps/dir/?api=1&destination=...`) expose exact coordinates **only** for staffed public handover spots after claim approval.

---

## 8. Key Architecture Decision Records (ADRs)

| ID | Decision | Rationale |
| --- | --- | --- |
| ADR-001 | Next.js 15.5.x App Router + React 19 + Tailwind | Matches uploaded `lostlink-frontend.zip`, supports Server/Client split, Route Handlers, native Vercel deployment |
| ADR-002 | Synthetic internal email + Identity Toolkit for roll-number login | Zero custom password hashes in Firestore; leverages Firebase Auth scrypt, brute-force protection, and disabled-account enforcement |
| ADR-003 | HTTP-only session cookie + Custom Claims | Mitigates XSS token theft for SSR/API routes while keeping Firebase Client SDK real-time listeners supported via scoped custom token when needed |
| ADR-004 | Split `itemsPublic` / `itemsPrivate` collections | Firestore rules are document-level, not field-level; splitting guarantees zero accidental field leaks on public queries |
| ADR-005 | Firestore region `asia-south1` (Mumbai) | Lowest latency and Indian data locality for MMMUT Gorakhpur |
| ADR-006 | Rule-based matching before AI | Deterministic, auditable, zero LLM cost/hallucination risk, explainable to students and admins |
