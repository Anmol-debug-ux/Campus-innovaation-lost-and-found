# Changelog

All notable changes to **LostLink** are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [0.2.0] - 2026-12-26 (on `feature/backend-core`)

### Added
- Next.js `15.5.31` App Router scaffold (`package.json`, `package-lock.json`, `tsconfig.json` strict + `noUncheckedIndexedAccess`, `next.config.ts` with security headers & `outputFileTracingRoot`, `tailwind.config.js`, `postcss.config.js`, `eslint.config.mjs`, `vitest.config.ts`).
- Firebase security & config files: `firebase.json`, `firestore.rules`, `firestore.indexes.json` (12 composite indexes + `rateLimits.expiresAt` TTL), `storage.rules` (MIME/size/SVG restrictions, private claims/registrations, default deny).
- Config & validation: `src/config/env.ts` (lazy Zod parsing), `src/config/campus.ts` (MMMUT Gorakhpur `26.7306, 83.4333` & 7 zones), `src/config/constants.ts`, `src/lib/validation/schemas.ts`.
- Security foundation (`src/server/security/`): `errors.ts`, `apiResponse.ts`, `rollNumber.ts` (normalize/regex/HMAC/mask/synthetic email), `rateLimit.ts` (Upstash/Firestore/memory), `appCheck.ts`, `csrf.ts`, `uploadValidation.ts` (magic bytes + UUID paths + SVG block), `piiScrubber.ts`, `suspiciousClaims.ts`, `geo.ts`.
- Firebase SDK & repositories (`src/lib/firebase/`): `client.ts` (with App Check & emulator support), `admin.ts` (lazy singleton), `repositories/` (`itemRepository.ts` atomic public/private split, `auditRepository.ts`, `userRepository.ts` + notifications).
- Auth, audit & services: `src/server/auth/` (`customClaims.ts`, `otp.ts`, `session.ts` with Identity Toolkit password check), `src/server/audit/logger.ts`, `src/server/services/notifications.ts`, `src/server/services/duplicateDetection.ts`.
- Rule-based explainable matching engine (`src/server/matching/engine.ts`) — 6 weighted signals, public-only input, never auto-confirms.
- Edge middleware (`src/middleware.ts`) and 31 backend API Route Handlers across `/api/health`, `/api/campus/locations`, `/api/auth/**`, `/api/users/**`, `/api/notifications/**`, `/api/uploads/**`, `/api/admin/**`, and `/api/superadmin/**`.
- Design system & owner-owned UI integrated from `lostlink-frontend.zip`: `src/app/globals.css`, `src/app/layout.tsx` (`next/font/google` for `Bricolage Grotesque` & `Figtree`), `src/components/ui/` (`Nav`, `Footer`, `Badge`, `CampusPreview`), `src/app/page.tsx`, `src/app/login/[role]/page.tsx`, `src/app/register/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/admin/page.tsx`, `src/app/superadmin/page.tsx`.
- Unit test suite (`tests/`): 4 files, 20 tests passing via Vitest.

### Fixed
- Migrated fonts from CSS `@import url(...)` to `next/font/google`.
- Standardized `/admin` and `/superadmin` routes (fixing `lostlink-frontend`'s `/login/superadmin` vs `/admin/super` mismatch) with fail-closed server-side role guards.
- Removed all mock in-memory data from the landing/dashboard/admin views.
- Fixed `AppError` details shape, 3 unused destructured variables flagged by ESLint, and Next.js parent lockfile warning.

### Security
- Zero secrets committed; `.firebaserc` intentionally omitted until dedicated LostLink Firebase project ID is provided.
- Teammate-owned workflow directories (`explore`, `item`, `report`, `claims`, `/api/items`, `/api/claims`, `/api/matches`, `/api/abuse-reports`, `components/items|claims|map|reports`) left untouched for conflict-free integration.

## [0.1.0-foundation] - 2026-12-26

### Added
- Repository governance (`README.md`, `CONTRIBUTING.md`, `.gitignore`, `.env.example`, `.github/CODEOWNERS`, `.github/pull_request_template.md`), Phase 2 engineering docs (`docs/*`), `docs/FRONTEND_AUDIT.md`, shared `src/types/*`, and tracking docs.
- Created and pushed branches `main`, `develop`, and `feature/backend-core` (`36e5daa`).
