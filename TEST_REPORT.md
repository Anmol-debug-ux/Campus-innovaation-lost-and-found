# Test Report

**Last Updated:** 2026-12-26  
**Branch:** `feature/backend-core`

> Honest reporting policy: Every row below records actual executed commands and exit codes. Nothing is fabricated or assumed passing.

## Automated Checks Executed

| Suite | Command | Exit Code | Result | Details |
| --- | --- | :---: | --- | --- |
| Type checking | `npm run typecheck` | `0` | **PASS** | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) |
| Lint | `npm run lint` | `0` | **PASS** | `eslint . --max-warnings=0` (0 errors, 0 warnings) |
| Unit tests | `npm test` | `0` | **PASS** | Vitest `v3.2.7`: **4 test files passed, 20/20 tests passed** (2.70s) |
| Production build | `npm run build` | `0` | **PASS** | Next.js `15.5.31`: 29/29 static generation pass, all 37 App Router pages/APIs + middleware compiled |

### Passing Vitest Suites
- `tests/auth/rollNumber.test.ts` (5 tests) — normalization, regex validation, HMAC stability/collision separation, masking, synthetic internal emails
- `tests/auth/validation.test.ts` (5 tests) — `.strict()` role-spoof rejection, preferences, E.164 phone & strong password rules, visitor email lowercasing, item & claim decision schemas
- `tests/security/securityHelpers.test.ts` (8 tests) — SVG/HTML/size/MIME upload blocks, JPEG/PNG/PDF magic bytes, safe UUID Storage paths, PII text scrubbing, deep audit summary redaction, suspicious claim heuristics, geo-fuzzing radii & directions URL
- `tests/workflows/matchingEngine.test.ts` (2 tests) — high-confidence rule-based matching with explanations, never auto-confirms (`status: 'suggested'`), temporal impossibility penalty

## Not Yet Run (Blocked on External Resources / Next Phases)

| Suite | Status | Reason |
| --- | --- | --- |
| Auth integration (live / emulator) | Not run | Needs dedicated LostLink Firebase project or Emulator suite run |
| Role / RBAC API integration | Not run | Needs Firebase Auth Emulator / seeded test project |
| Firestore & Storage Rules tests | Not run | `@firebase/rules-unit-testing` emulator run pending |
| Notification (FCM push) live test | Not run | Needs VAPID key + dedicated Firebase project |
| Lost / Found workflow UI & API tests | Not run | Teammate routes (`feature/lost-found-workflows`) not merged yet |
| Google Maps JS API live test | Not run | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` not configured yet |
| Vercel Preview / Production smoke test | Not run | Vercel GitHub integration not connected yet |
