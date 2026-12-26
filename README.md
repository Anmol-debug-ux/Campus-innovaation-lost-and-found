# LostLink — Campus Lost & Found Platform

LostLink is a security-first campus lost-and-found platform built for **Madan Mohan Malaviya University of Technology (MMMUT), Gorakhpur, Uttar Pradesh, India**.

> **Project Status:** Foundation Phase (Phase 1–2 Complete) — Repository structure, branch strategy, architecture documentation, API contracts, database schema, security blueprint, frontend audit, and shared TypeScript contracts are established. Application runtime scaffolding, Firebase project binding, and feature implementation follow on dedicated branches.

---

## Key Objectives

- **Role-based campus accounts:** Students (roll number + password + mobile OTP), Visitors (email/password + email verification), Admins, and Super Admins using server-verified Firebase Custom Claims and HTTP-only session cookies.
- **Public vs. private data separation:** Public item listings never expose contact numbers, roll numbers, hidden ownership details, or exact coordinates of valuables/private residences.
- **Guided recovery workflow:** Lost/Found reports, duplicate detection, rule-based matching with explainable confidence scores, ownership verification claims, admin approval, staffed campus handover confirmation, and returned status tracking.
- **Campus map with safe fallbacks:** Google Maps JavaScript API centered on MMMUT Gorakhpur (`26.7306° N, 83.4333° E`, configurable) with 2D/satellite fallback, approximate public pins, private claim meeting locations, and optional 3D/custom building markers where supported.
- **Defense-in-depth security:** Firestore & Storage Security Rules, Firebase App Check, rate limiting, suspicious claim detection, upload validation, abuse reporting, and immutable admin audit logs.

---

## Technology Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router) + React 19 + TypeScript (strict) |
| Styling | Tailwind CSS (preserving `lostlink-frontend` Navy/Paper/Cyan/Blue design tokens) |
| Authentication | Firebase Authentication (Custom Claims, HTTP-only session cookies, server-side roll-number flow, Phone OTP) |
| Database | Cloud Firestore (public/private collection split) |
| Storage | Firebase Cloud Storage (validated image uploads, private claim evidence) |
| Backend Compute | Next.js Route Handlers + Firebase Cloud Functions v2 |
| Notifications | Firebase Cloud Messaging (FCM) + in-app notification feed |
| Maps | Google Maps JavaScript API (configurable MMMUT center, 2D/satellite default + 3D/custom overlay where available) |
| Deployment | Vercel (GitHub integration: `main` → Production, `develop`/PRs → Preview) |

---

## Branch Strategy

| Branch | Purpose | Protection |
| --- | --- | --- |
| `main` | Stable production branch deployed by Vercel | PR only, approved by Project Owner, no force-push |
| `develop` | Integration branch for verified features | PR only, checks passing |
| `feature/backend-core` | Project Owner: Firebase, Auth, RBAC, Security Rules, API foundation, matching core, docs | Owner feature branch |
| `feature/lost-found-workflows` | Teammate: Lost/Found UI workflows, claims, handover, map UI, abuse reporting | Teammate feature branch |

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [docs/TEAM_WORKFLOW.md](./docs/TEAM_WORKFLOW.md) for strict file-ownership boundaries.

---

## Documentation Index

| Document | Contents |
| --- | --- |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System architecture, auth sequence, public/private split, matching engine, map strategy, folder layout |
| [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) | Firestore collections, fields, access policies, indexes, Storage paths |
| [docs/API_CONTRACT.md](./docs/API_CONTRACT.md) | Complete REST API endpoints, auth/role guards, payloads, errors, rate limits |
| [docs/SECURITY_RULES.md](./docs/SECURITY_RULES.md) | Threat model, RBAC matrix, custom claims, Firestore/Storage rules blueprints, verification plan |
| [docs/TEAM_WORKFLOW.md](./docs/TEAM_WORKFLOW.md) | Strict file ownership, branch/PR protocol, conflict prevention, teammate onboarding |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Vercel auto-deploy, Firebase setup (`asia-south1`), env vars, Maps API restrictions |
| [docs/FRONTEND_AUDIT.md](./docs/FRONTEND_AUDIT.md) | Inspection and integration plan for the uploaded `lostlink-frontend.zip` MVP |

### Tracking & Handoff Files

- [PROJECT_PROGRESS.md](./PROJECT_PROGRESS.md) — Current phase completion & environment verification
- [CHANGELOG.md](./CHANGELOG.md) — Versioned change history
- [TEST_REPORT.md](./TEST_REPORT.md) — Actual recorded test runs (no fabricated results)
- [NEXT_STEPS.md](./NEXT_STEPS.md) — Immediate next actions & continuation prompt

---

## Shared Typed Contracts

All client, server, and teammate workflow code must program against the shared contracts in `src/types/`:

- `src/types/common.ts` — Response envelopes, pagination, geo coordinates, error codes
- `src/types/auth.ts` — Roles, permissions, custom claims, account models, auth DTOs
- `src/types/item.ts` — Public/private item reports, campus locations, filters, duplicate checks
- `src/types/claim.ts` — Claims, ownership verification, suspicious signals, handovers, abuse reports
- `src/types/match.ts` — Rule-based matching scores, confidence indicators, explanations
- `src/types/notification.ts` — Notification records, preferences, FCM tokens
- `src/types/audit.ts` — Immutable audit log schemas
- `src/types/index.ts` — Barrel exports and async repository interfaces

---

## Environment Setup (Preview)

No real Firebase project or secrets are bound yet. Copy `.env.example` to `.env.local` once the dedicated LostLink Firebase project and Google Maps API key are created:

```bash
cp .env.example .env.local
```

Never commit `.env.local`, service account JSON keys, or API secrets.
