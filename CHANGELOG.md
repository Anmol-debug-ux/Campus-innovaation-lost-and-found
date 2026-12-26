# Changelog

All notable changes to **LostLink** are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [0.4.0] - 2026-12-26 (on `feature/backend-core`)

### Changed
- **Replaced Google Maps Platform with custom LostLink Schematic Campus Map** (`src/components/map/CampusMap.tsx`): self-contained interactive SVG requiring zero external map APIs, zero API keys, zero Map IDs, and zero billing.
- Updated `src/config/campus.ts` with all 10 required MMMUT Gorakhpur schematic locations (`Main Gate`, `Academic Blocks`, `Central Library`, `Administrative Building`, `Canteen`, `Boys Hostel`, `Girls Hostel`, `Playground`, `Auditorium`, `Workshop Area`), illustrative SVG coordinates, and legacy alias resolution (`cse-department` → `academic-blocks`, `cafeteria` → `canteen`, `sports-ground` → `playground`, `hostel-area` → `boys-hostel`).
- Updated `/explore` (`ExploreClient.tsx`) with **All Items**, **Lost Items**, **Found Items** pills, category filter, search by item name, and Map/List/Grid view toggles (defaulting to Map view).
- Updated `/report/[type]` (`ReportForm.tsx`) with synchronized **campus location dropdown + clickable SVG map** picker.
- Updated home page (`/`) to render the interactive `<CampusMap items={recent} />` directly.
- Updated `/item/[id]` (`ItemDetailClient.tsx`) to enable zoom controls on the schematic map.

### Removed
- Uninstalled `@vis.gl/react-google-maps` from `package.json` / `package-lock.json`.
- Removed `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`, `NEXT_PUBLIC_ENABLE_3D_MAP`, and unused public lat/lng/zoom vars from `src/config/env.ts`, `.env.example`, and local `.env.local`.

### Fixed
- **Critical runtime bug caught during live testing:** Fixed Next.js App Router dynamic slug conflict under `/api/matches/` (`[itemId]` vs `[matchId]`) by unifying both handlers under `src/app/api/matches/[id]/` (keeping exact URL paths unchanged).
- Made `CampusMap` responsive without desktop horizontal clipping at `100%` zoom (`min-w-[460px] sm:min-w-0`).

### Added
- `tests/workflows/campusMap.test.ts` (3 tests covering all 10 required zones, SVG bounds, legacy aliases, and hostel privacy flags).

## [0.3.0] - 2026-12-26
- Created `lostlink-mmmut-2026`, completed workflow APIs/pages, Cloud Functions v2, FCM service worker (`d635d40`).

## [0.2.0] - 2026-12-26
- Next.js `15.5.31` scaffold, Firebase rules/indexes, auth/RBAC/audit/matching/security core (`7ed35d2`).

## [0.1.0-foundation] - 2026-12-26
- Governance, docs, `src/types/*`, `main`/`develop`/`feature/backend-core` branches (`36e5daa`).
