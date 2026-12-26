# Test Report

**Last Updated:** 2026-12-26  
**Branch:** `feature/backend-core`

> Honest reporting policy: Every row records actual executed commands and exit codes. Nothing is fabricated.

## Automated Checks Executed

| Suite | Command | Exit Code | Result | Details |
| --- | --- | :---: | --- | --- |
| Type checking | `npm run typecheck` | `0` | **PASS** | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) |
| Lint | `npm run lint` | `0` | **PASS** | `eslint . --max-warnings=0` (0 errors, 0 warnings) |
| Unit tests | `npm test` | `0` | **PASS** | Vitest `v3.2.7`: **5 test files passed, 22/22 tests passed** (4.34s) |
| Production build | `npm run build` | `0` | **PASS** | Next.js `15.5.31`: 33/33 static generation pass, **53 App Router pages/APIs + middleware** compiled |

### Passing Vitest Suites
- `tests/auth/rollNumber.test.ts` (5 tests)
- `tests/auth/validation.test.ts` (5 tests)
- `tests/security/securityHelpers.test.ts` (8 tests)
- `tests/workflows/matchingEngine.test.ts` (2 tests)
- `tests/workflows/duplicateDetection.test.ts` (2 tests)

## Not Yet Run (Pending Console Activation / External Keys)
- Live Firestore / Storage / Auth rules deploy & emulator tests (Firestore API not yet enabled on `lostlink-mmmut-2026`).
- Live student roll-number login, OTP, FCM push, and email verification (awaiting Firebase Console Auth enablement + Service Account key in `.env.local`).
- Live Google Maps JS API tile rendering (awaiting `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`; `CampusPreview` fallback active).
- Vercel Preview & Production deployment smoke tests (Vercel project not linked yet).
