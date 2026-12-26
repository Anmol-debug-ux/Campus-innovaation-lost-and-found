# Changelog

All notable changes to **LostLink** are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [0.1.0-foundation] - 2026-12-26

### Added
- Repository governance and onboarding: `README.md`, `CONTRIBUTING.md`, `.gitignore`, `.env.example`, `.github/CODEOWNERS`, `.github/pull_request_template.md`.
- Complete Phase 2 engineering docs:
  - `docs/ARCHITECTURE.md` (Next.js 15 App Router + Firebase + Google Maps + Vercel, roll-number auth diagram, public/private split, matching engine, ADRs)
  - `docs/DATABASE_SCHEMA.md` (Firestore collections, composite indexes, Storage layout)
  - `docs/API_CONTRACT.md` (full REST route contract, response envelope, error codes, rate limits)
  - `docs/SECURITY_RULES.md` (threat model, custom claims, RBAC matrix, Firestore & Storage rules blueprints, suspicious claim heuristics)
  - `docs/TEAM_WORKFLOW.md` (branch topology, strict file-ownership matrix, PR review protocol)
  - `docs/DEPLOYMENT.md` (dedicated Firebase project setup in `asia-south1`, Google Maps restrictions, Vercel GitHub integration)
  - `docs/FRONTEND_AUDIT.md` (full inspection of uploaded `lostlink-frontend.zip` with bugs/gaps & integration plan)
- Shared contract-first TypeScript interfaces in `src/types/` (`common`, `auth`, `item`, `claim`, `match`, `notification`, `audit`, `index` barrel + async repository contracts).
- Tracking & handoff docs: `PROJECT_PROGRESS.md`, `CHANGELOG.md`, `TEST_REPORT.md`, `NEXT_STEPS.md`.
- Git branch structure: `main`, `develop`, and `feature/backend-core`.

### Security
- Documented strict separation of `itemsPublic` vs `itemsPrivate` and server-only `rollNumberDirectory` / `studentEligibility`.
- Ensured zero secrets, zero credentials, and zero references to unrelated existing Firebase projects were written.
