# LostLink — Project Progress

**Last Updated:** 2026-12-26  
**Active Branch:** `feature/backend-core`  
**Production Branch:** `main`  
**Integration Branch:** `develop`

---

## Dedicated Firebase Project (NEW — Old Projects Untouched)

- **Project ID:** `lostlink-mmmut-2026` (`.firebaserc` points here)
- **Project Number:** `571028716573` · **Display Name:** `LostLink MMMUT`
- **Web App:** `LostLink Web` (`1:571028716573:web:0c59d71a37923f4a4c1af4`)
- **Old projects (`attendly-d2b67`, `mantrastra-assessment-portal`):** untouched, zero references in code/config

## Map Architecture (Updated — Zero External Map APIs)

- Removed `@vis.gl/react-google-maps`, Google Maps API keys, Map IDs, and 3D map env requirements completely.
- Replaced with custom self-contained interactive schematic SVG map (`src/components/map/CampusMap.tsx`) for MMMUT Gorakhpur covering all 10 required zones:
  **Main Gate, Academic Blocks, Central Library, Administrative Building, Canteen, Boys Hostel, Girls Hostel, Playground, Auditorium, Workshop Area**.
- Red (`L`) markers for lost items, Green (`F`) markers for found items, clickable item detail popup with image/category/date/description/approximate location/`View Details`, zoom controls (`75%–200%`), legend, schematic disclaimer, synchronized dropdown + map-click location picker, and All/Lost/Found/category/search/list/grid filters.
- Uses the existing LostLink backend/API data structure (`campusLocationId`, `itemsPublic`) with zero hardcoded sample records.

---

## Phase Status

| Phase | Description | Status |
| --- | --- | --- |
| Phase 1–2 | Repo, branches (`main`, `develop`, `feature/backend-core`), docs, `src/types/*` | Complete |
| Phase 3 | New Firebase project (`lostlink-mmmut-2026`) + Web App + Auth/OTP/RBAC/audit/repos | Code complete; Console API activation pending |
| Phase 4 | Items, duplicate check, claims, chat, withdraw, handover dual confirm, abuse reports | Complete (fixed `/api/matches/[id]` slug conflict) |
| Phase 5 | Rule-based explainable matching engine | Complete & unit-tested |
| Phase 6 | Custom LostLink Schematic Campus Map (zero API keys, zero billing) | Complete, live-browser verified |
| Phase 7 | Firestore/Storage rules, indexes, App Check, CSRF, rate limits, upload validation | Complete |
| Phase 8–9 | Governance & `lostlink-frontend` design system integration | Complete |
| Phase 10 | `typecheck`, `lint`, `test` (25/25 Vitest), `build`, live browser verification | Passing |
| Phase 11–12 | Vercel deployment guide & handoff docs | Pending owner Vercel link & Firebase Console activation |
