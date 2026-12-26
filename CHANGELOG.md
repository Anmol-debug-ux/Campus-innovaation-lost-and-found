# Changelog

All notable changes to **LostLink** are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [0.3.0] - 2026-12-26 (on `feature/backend-core`)

### Added
- Created brand-new dedicated Firebase project **`lostlink-mmmut-2026`** (`571028716573`), registered **`LostLink Web`** app (`1:571028716573:web:0c59d71a37923f4a4c1af4`), configured `.firebaserc`, and wrote public Web SDK values to gitignored `.env.local` (old projects untouched).
- Remaining Firestore repositories: `src/lib/firebase/repositories/claimRepository.ts` (suspicious claim evaluation, claim chat with pre-approval PII redaction, dual-confirmation hashed handover verification), `matchRepository.ts`, `abuseRepository.ts`.
- 12 Lost & Found workflow API routes:
  - `/api/items`, `/api/items/duplicate-check`, `/api/items/[id]`
  - `/api/matches/[itemId]`, `/api/matches/[matchId]/dismiss`
  - `/api/claims`, `/api/claims/[id]`, `/api/claims/[id]/messages`, `/api/claims/[id]/withdraw`, `/api/claims/[id]/handover`, `/api/claims/[id]/handover/confirm`
  - `/api/abuse-reports`
- Interactive Google Maps component `src/components/map/CampusMap.tsx` using `@vis.gl/react-google-maps`, `AdvancedMarker`, `Pin`, `mapId`, `internalUsageAttributionIds={['gmp_git_agentskills_v1']}`, 2D/Satellite toggle, optional tilt 3D flag, and automatic `CampusPreview` fallback when no key is set.
- Complete user workflow UI pages & components:
  - `/explore` (`ExploreClient`, `ItemCard`)
  - `/item/[id]` (`ItemDetailClient` with claim & abuse forms + explainable match cards for owner/admin)
  - `/report/[type]` (`ReportForm` with full field names, `URL.revokeObjectURL` cleanup, duplicate warning, high-value fuzzing flag, campus zone selector)
  - `/claims` (`ClaimsClient` with submitted claims, redacted incoming claims, 6-digit handover confirmation)
- FCM Web Push background service worker (`public/firebase-messaging-sw.js` — zero hardcoded keys).
- Firebase Cloud Functions v2 scaffold (`functions/package.json`, `functions/tsconfig.json`, `functions/src/index.ts` in `asia-south1`).
- Duplicate detection unit tests (`tests/workflows/duplicateDetection.test.ts`).

### Fixed
- Removed unused `eslint-disable` comment from `public/firebase-messaging-sw.js`.

## [0.2.0] - 2026-12-26 (on `feature/backend-core`)
- Next.js `15.5.31` scaffold, Firebase rules/indexes, auth/RBAC/audit/matching/security core, 31 backend API routes, design system & owner pages, 20 Vitest tests (`7ed35d2`, pushed to `origin/feature/backend-core`).

## [0.1.0-foundation] - 2026-12-26
- Governance, docs, `src/types/*`, `main`/`develop`/`feature/backend-core` branches (`36e5daa`).
