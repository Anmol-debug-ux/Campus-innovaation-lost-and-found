# LostLink — Project Progress

**Last Updated:** 2026-12-26  
**Active Branch:** `feature/backend-core`  
**Production Branch:** `main`  
**Integration Branch:** `develop`

---

## Dedicated Firebase Project (NEW — Old Projects Untouched)

- **Project ID:** `lostlink-mmmut-2026` (`.firebaserc` points here)
- **Project Number:** `571028716573`
- **Display Name:** `LostLink MMMUT`
- **Web App:** `LostLink Web` (`1:571028716573:web:0c59d71a37923f4a4c1af4`)
- **Client config:** written to gitignored `.env.local` (never committed)
- **Old projects (`attendly-d2b67`, `mantrastra-assessment-portal`):** untouched, zero references in code/config
- **Console activation still needed (billing/service enablement):**
  - Enable **Cloud Firestore** API & create database in `asia-south1` (Mumbai)
  - Enable **Firebase Authentication** (Email/Password + Phone OTP)
  - Enable **Cloud Storage** (`asia-south1`)
  - Generate **Service Account** key for server-only `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` (place in `.env.local` and Vercel — never commit)
  - Enable **Cloud Functions v2** (if deploying `functions/`, requires Blaze plan)

---

## Phase Status

| Phase | Description | Status |
| --- | --- | --- |
| Phase 1 | Repository setup, branches (`main`, `develop`, `feature/backend-core`), `7ed35d2` pushed to GitHub | Complete |
| Phase 2 | Architecture docs, schema, API contracts, security blueprint, shared `src/types/*` | Complete |
| Phase 3 | Brand-new Firebase project (`lostlink-mmmut-2026`) created + Web App registered + Admin/Client SDKs + auth/OTP/recovery/claims/audit/notifications | Code complete; Console API activation & service account pending |
| Phase 4 | Full Lost & Found workflows: items, duplicate check, claims, redacted incoming view, claim chat (PII scrub), withdraw, handover directions + 6-digit dual confirmation, abuse reports | Complete (APIs + UI pages) |
| Phase 5 | Rule-based explainable matching engine (6 weighted signals, public-only input, never auto-confirms) | Complete & unit-tested |
| Phase 6 | Google Maps JS API (`@vis.gl/react-google-maps`, `AdvancedMarker`, `Pin`, `mapId`, `gmp_git_agentskills_v1`, 2D/Satellite + optional tilt + `CampusPreview` fallback) | Complete; API key optional/pending |
| Phase 7 | `firestore.rules`, `storage.rules`, `firestore.indexes.json`, App Check, CSRF, rate limit, upload magic bytes, PII scrub, suspicious claim heuristics | Complete; emulator rules tests pending |
| Phase 8 | Ownership & PR workflow governance (`CODEOWNERS`, `CONTRIBUTING.md`, `TEAM_WORKFLOW.md`) | Complete (sole owner developing on `feature/backend-core`) |
| Phase 9 | `lostlink-frontend.zip` design system integrated across all owner & workflow pages | Complete |
| Phase 10 | `typecheck`, `lint`, `test` (22/22 Vitest), `build` (53 routes + middleware) | Passing |
| Phase 11 | Vercel GitHub auto-deploy under owner account | Pending (`docs/DEPLOYMENT.md` ready) |
| Phase 12 | Tracking & handoff docs | Updated |
