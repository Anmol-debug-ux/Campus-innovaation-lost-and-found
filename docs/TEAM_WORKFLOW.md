# LostLink — Team Workflow & File Ownership

## 1. Branch Topology

```mermaid
flowchart LR
    main["main (Production / Vercel Prod)"]
    develop["develop (Integration / Vercel Preview)"]
    owner["feature/backend-core (Project Owner)"]
    teammate["feature/lost-found-workflows (Teammate)"]

    main --- develop
    develop --> owner
    develop --> teammate
    owner -. PR + Review .-> develop
    teammate -. PR + Owner Approval .-> develop
    develop -. Release PR + Owner Approval .-> main
```

---

## 2. Workstream & Strict File Ownership Matrix

To avoid merge conflicts, each branch edits ONLY its assigned directories.

| Path Pattern | Owner Branch | Notes |
| --- | --- | --- |
| `src/types/**` | Shared (Owner approves) | Contract-first! Coordinate changes via small PR before coding dependents |
| `docs/**`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `PROJECT_PROGRESS.md`, `TEST_REPORT.md`, `NEXT_STEPS.md` | `feature/backend-core` | Owner maintains architecture & tracking |
| `src/config/**`, `src/middleware.ts`, `next.config.*`, `tsconfig.json`, `package.json`, `tailwind.config.*` | `feature/backend-core` | Coordinate any new npm package before installing |
| `src/lib/firebase/**` | `feature/backend-core` | Client/Admin SDK, repos, Storage, Messaging, App Check |
| `src/server/**` | `feature/backend-core` | Auth, roll-number login, OTP, rate limiter, matching engine, audit |
| `src/app/api/auth/**`, `src/app/api/users/**`, `src/app/api/admin/**`, `src/app/api/superadmin/**`, `src/app/api/uploads/**`, `src/app/api/notifications/**`, `src/app/api/audit/**`, `src/app/api/campus/**`, `src/app/api/health/**` | `feature/backend-core` | Backend core endpoints |
| `src/app/login/**`, `src/app/register/**`, `src/app/dashboard/**`, `src/app/admin/**`, `src/app/superadmin/**` | `feature/backend-core` | Auth & admin portals |
| `src/components/ui/**`, `src/components/auth/**`, `src/components/admin/**` | `feature/backend-core` | Shared shell & admin UI (teammate consumes `ui/**` without modifying) |
| `functions/**`, `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `storage.rules` | `feature/backend-core` | Cloud Functions & rules |
| `tests/auth/**`, `tests/security/**` | `feature/backend-core` | Auth & rules emulator tests |
| `src/components/items/**`, `src/components/claims/**`, `src/components/map/**`, `src/components/reports/**` | `feature/lost-found-workflows` | Workflow UI components |
| `src/app/explore/**`, `src/app/item/**`, `src/app/report/**`, `src/app/claims/**` | `feature/lost-found-workflows` | Lost/found user journey pages |
| `src/app/api/items/**`, `src/app/api/claims/**`, `src/app/api/matches/**`, `src/app/api/abuse-reports/**` | `feature/lost-found-workflows` | Implements `docs/API_CONTRACT.md` using owner repos/auth guards |
| `src/lib/workflows/**` | `feature/lost-found-workflows` | Client state, search/filter helpers, handover helpers |
| `tests/workflows/**` | `feature/lost-found-workflows` | Lost/found, claim, handover, map workflow tests |

---

## 3. Teammate Onboarding Commands

After the Project Owner adds the teammate as a GitHub collaborator:

```bash
git clone https://github.com/Anmol-debug-ux/Campus-innovaation-lost-and-found.git
cd Campus-innovaation-lost-and-found
git fetch origin
git checkout -b feature/lost-found-workflows origin/develop
```

Before starting daily work:

```bash
git fetch origin
git rebase origin/develop   # on your own unshared branch, or merge origin/develop if shared
```

---

## 4. Contract-First Integration Protocol

1. Teammate imports types from `@/types` and follows `docs/API_CONTRACT.md`.
2. Teammate calls server helpers (`requireVerifiedUser`, `getItemRepository`, `runMatchingEngine`, `writeAuditLog`) rather than bypassing security or initializing a second Firebase Admin instance.
3. If a missing field or helper is discovered, open a short request (GitHub Issue or comment) — do NOT rewrite `src/server/` or `firestore.rules` inside `feature/lost-found-workflows`.

---

## 5. Pull Request Review Checklist (Project Owner)

When the teammate opens a PR from `feature/lost-found-workflows` → `develop`:
1. Inspect diff for files outside `feature/lost-found-workflows` ownership.
2. Verify no hardcoded secrets, raw roll numbers, phones, exact coordinates, or skipped auth checks.
3. Confirm compatibility with `src/types/` and `docs/API_CONTRACT.md`.
4. Pull the PR branch locally or check Vercel Preview URL.
5. Run `typecheck`, `lint`, `build`, and workflow/security tests.
6. Check for merge conflicts against `develop`.
7. **Merge only after explicit Project Owner approval.** Never auto-merge.
