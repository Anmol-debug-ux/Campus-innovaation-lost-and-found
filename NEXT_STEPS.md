# Next Steps & Handoff Guide

## Immediate Decisions Needed From Project Owner

1. **Dedicated Firebase Project:** Create (or confirm the ID of) a dedicated Firebase project for LostLink (do **not** reuse `attendly-d2b67` or `mantrastra-assessment-portal`). Confirm region `asia-south1` (Mumbai) and whether to also create a separate dev project for Vercel Previews.
2. **Teammate GitHub Username:** Add your teammate as a collaborator on GitHub and share their `@username` to activate their rules in `.github/CODEOWNERS`.
3. **MMMUT Roll-Number Format & OTP Provider:** Confirm the official MMMUT roll-number pattern (e.g., `^[0-9]{10}$` vs alphanumeric) and whether to use Firebase Phone Auth alone for OTP initially.
4. **Google Maps API Key:** Confirm whether you want to create the restricted Maps JS API key now (optional during initial dev since the fallback interactive campus grid works without a key).

---

## Ordered Next Engineering Steps (on `feature/backend-core`)

1. **App Scaffolding & Theme Integration (Controlled Phase 9 Step):**
   - Initialize Next.js 15.5.x + React 19 + TypeScript (strict) + Tailwind 3.4 + ESLint + Vitest + Zod.
   - Port design tokens (`navy #0B1730`, `paper #F7F5EF`, `cyan #35C3E8`, `blue #2457D6`, `.tag` card motif) and migrate `Bricolage Grotesque` / `Figtree` to `next/font/google`.
   - Wire `src/config/env.ts` (Zod env validation) and `src/config/campus.ts` (MMMUT Gorakhpur configurable zones).
2. **Phase 3 — Firebase Foundation:**
   - Implement `src/lib/firebase/client.ts` (with App Check hook) and `src/lib/firebase/admin.ts`.
   - Implement Firestore repositories (`items`, `claims`, `matches`, `notifications`, `audit`, `users`).
   - Implement roll-number login (`/api/auth/student/login`), visitor signup, session cookies, custom claims, OTP endpoints, recovery flow, logout, and rate limiting.
   - Implement Admin & Super Admin endpoints with immutable `auditLogs`.
3. **Phase 5 — Rule-Based Matching Engine:**
   - Implement `src/server/matching/engine.ts` with unit tests against realistic MMMUT campus items.
4. **Phase 7 — Rules & Emulator Tests:**
   - Author `firestore.rules`, `firestore.indexes.json`, `storage.rules`, `firebase.json`, and `@firebase/rules-unit-testing` suite.
5. **Teammate Handoff (`feature/lost-found-workflows`):**
   - Teammate branches from `develop` once scaffolding + auth helpers are merged, integrates `explore`, `item/[id]`, `report/[type]`, `claims`, and `CampusMap` (Google Maps + fallback) strictly following `src/types/` and `docs/API_CONTRACT.md`.
6. **Phase 10–11 — Full Verification & Vercel Auto-Deploy:**
   - Run full test matrix, record actual outputs in `TEST_REPORT.md`, connect Vercel GitHub repo (`main` prod / `develop` & PR preview), verify live HTTPS deployment.

---

## Continuation Prompt (Copy-Paste When Resuming)

```text
Continue LostLink in C:\Users\anmol.DESKTOP-36NQ6LI\.gemini\antigravity\scratch\Campus-innovaation-lost-and-found on branch feature/backend-core.
Read PROJECT_PROGRESS.md, NEXT_STEPS.md, docs/ARCHITECTURE.md, docs/API_CONTRACT.md, docs/SECURITY_RULES.md, docs/FRONTEND_AUDIT.md, and src/types/index.ts first.
Check git status and branch state. Do not touch attendly-d2b67 or mantrastra-assessment-portal. Do not overwrite teammate work or force-push.
Next task: scaffold Next.js 15 + TypeScript + Tailwind + ESLint + Vitest + Zod, integrate the design system and base shell from lostlink-frontend (fixing the documented audit bugs), and begin Phase 3 Firebase foundation using the Firebase project ID I provide.
```
