# Test Report

**Last Updated:** 2026-12-26  
**Branch:** `feature/backend-core`

> Honest reporting policy: Every row records actual executed commands, exit codes, and verified browser observations.

## Automated Checks Executed

| Suite | Command | Exit Code | Result | Details |
| --- | --- | :---: | --- | --- |
| Zero Google Maps SDK/key scan | PowerShell `Select-String` (123 files) | `0` | **PASS** | Zero `@vis.gl/react-google-maps`, `NEXT_PUBLIC_GOOGLE_MAPS_*`, `NEXT_PUBLIC_ENABLE_3D_MAP`, or `DEMO_MAP_ID` refs |
| Type checking | `npm run typecheck` | `0` | **PASS** | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) |
| Lint | `npm run lint` | `0` | **PASS** | `eslint . --max-warnings=0` (0 errors, 0 warnings) |
| Unit tests | `npm test` | `0` | **PASS** | Vitest `v3.2.7`: **6 test files passed, 25/25 tests passed** |
| Production build | `npm run build` | `0` | **PASS** | Next.js `15.5.31`: 33/33 static generation pass, **53 App Router pages/APIs + middleware** (`/explore`, `/item/[id]` dropped from `127 kB` → `114 kB`) |

## Live Browser Verification (`http://localhost:3000`, zero external API keys)

- **Issue caught & fixed on run 1:** `next start` threw HTTP 500 across routes due to sibling slug conflict (`[itemId]` vs `[matchId]`) under `/api/matches/`. Unified under `/api/matches/[id]/`, rebuilt, restarted, and re-verified.
- **Home page (`/`):** `HTTP 200`, all 10 labeled schematic MMMUT locations visible, schematic disclaimer and legend visible.
- **Explore page (`/explore`):** `All Items`, `Lost Items`, `Found Items` filter pills toggle cleanly; zoom controls verified (`100%` → `125%` → `75%` → `Reset 100%`); Map/List/Grid toggles work; search (`"Calculator"`) & category filter (`"Electronics"`) work; zero console errors; zero `googleapis.com/maps` requests.
- **Report Lost page (`/report/lost`):** Clicking `Central Library` on SVG updated dropdown to `central-library`; selecting `Canteen` in dropdown highlighted `Canteen` (`aria-pressed="true"`) on SVG.
- **Mobile viewport (`390x844`):** No page-level overflow; internal map scroll container pans cleanly.
- **Desktop polish applied post-screenshot:** Changed inner SVG wrapper from fixed `minWidth: '640px'` to `min-w-[460px] sm:min-w-0` so right-edge zones (`Boys Hostel`, `Playground`, compass rose) fit without desktop horizontal clipping at `100%` zoom.

## Not Yet Run (Pending External Setup)
- Live marker popup clicks with real approved Firestore records (pending Firebase Console Firestore/Auth enablement on `lostlink-mmmut-2026` + real report submissions — no hardcoded sample items used).
- Live report submission persistence, roll-number auth, OTP, Storage uploads, and Vercel deployment smoke tests.
