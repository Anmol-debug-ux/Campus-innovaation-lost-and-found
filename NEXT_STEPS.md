# Next Steps & Handoff Guide

## Ready Decisions / Inputs Needed From Project Owner

1. **Dedicated Firebase Project ID:** Create a new Firebase project (e.g., `lostlink-mmmut-prod`, optionally `lostlink-mmmut-dev`) in region `asia-south1` (Mumbai). **Do not reuse** `attendly-d2b67` or `mantrastra-assessment-portal`. Once ready, share the project ID (never paste private keys in chat—place secrets in `.env.local` and Vercel Environment Variables).
2. **Teammate GitHub Username:** Once your teammate accepts the GitHub collaborator invite, share their `@username` so `.github/CODEOWNERS` can be activated.
3. **MMMUT Roll-Number Format:** Confirm the exact regex (currently configurable via `STUDENT_ROLL_NUMBER_REGEX`, default `^[A-Z0-9]{6,15}$`).
4. **Google Maps JS API Key:** Create a referrer-restricted key (Maps JavaScript API only) when ready to replace the `CampusPreview` fallback on the map views.
5. **Merge Approval:** When you're happy with `feature/backend-core`, approve opening/merging a PR into `develop` so your teammate can branch `feature/lost-found-workflows` directly off the scaffolded app + backend core!

---

## Immediate Engineering Actions

1. **Connect Firebase project & deploy rules/indexes:**
   - Add `.firebaserc` pointing strictly to the dedicated LostLink Firebase project.
   - Populate `.env.local` from `.env.example` (never commit `.env.local`).
   - Run `firebase deploy --only firestore:rules,firestore:indexes,storage:rules --project <LOSTLINK_PROJECT_ID>`.
2. **Add Firebase Emulator rules tests (`@firebase/rules-unit-testing`):**
   - Test unauthorized reads/writes on `itemsPrivate`, `claims`, `users`, `rollNumberDirectory`, `auditLogs`, and `storage.rules` uploads.
3. **Teammate workflow implementation (`feature/lost-found-workflows`):**
   - Build `/explore`, `/item/[id]`, `/report/[type]`, `/claims`, `/api/items/**`, `/api/claims/**`, `/api/matches/**`, `/api/abuse-reports/**`, and `src/components/map/CampusMap.tsx` strictly against `src/types/` and `docs/API_CONTRACT.md`.
4. **End-to-End & Vercel Deployment (Phase 10–11):**
   - Connect `Anmol-debug-ux/Campus-innovaation-lost-and-found` to Vercel (`main` → Production, `develop` & PRs → Preview).
   - Verify live HTTPS URL, headers, `/api/health`, auth flows, and privacy guarantees.

---

## Continuation Prompt

```text
Continue LostLink in C:\Users\anmol.DESKTOP-36NQ6LI\.gemini\antigravity\scratch\Campus-innovaation-lost-and-found on branch feature/backend-core.
Read PROJECT_PROGRESS.md, TEST_REPORT.md, NEXT_STEPS.md, and docs/API_CONTRACT.md first.
All backend-core scaffolding, Firebase Admin/Client SDKs, roll-number auth, OTP, audit logs, matching engine, security rules, and 20 unit tests currently pass (typecheck, lint, test, build = exit 0).
Do not touch attendly-d2b67 or mantrastra-assessment-portal. Do not overwrite teammate-owned paths or force-push.
```
