# Next Steps & Handoff Guide

## 1. Confirm Backend Database Preference
- LostLink's existing backend/auth/storage uses **Firebase** (new dedicated project **`lostlink-mmmut-2026`**, old projects untouched).
- The new schematic campus map itself requires **zero** external APIs, **zero** map keys, and **zero** billing.
- If you want to keep Firebase, complete the Console activation steps below. If you want to migrate the entire backend off Firebase, specify your target database/auth stack before changing existing auth/claims/admin workflows.

## 2. Enable Services in `lostlink-mmmut-2026` (if keeping Firebase)
1. **Cloud Firestore:** Enable API & create Native database in **`asia-south1`** (Mumbai).
2. **Authentication:** Enable **Email/Password** and **Phone** providers.
3. **Cloud Storage:** Create bucket in **`asia-south1`**.
4. **Service Account Key:** Project Settings → Service accounts → Generate new private key → put `FIREBASE_CLIENT_EMAIL` & `FIREBASE_PRIVATE_KEY` into `.env.local` and Vercel env vars (**never commit or paste in chat**).
5. Deploy rules & indexes:
   ```powershell
   firebase deploy --only firestore:rules,firestore:indexes,storage:rules --project lostlink-mmmut-2026
   ```

## 3. Deploy via Vercel (Your Account)
1. Merge `feature/backend-core` → `develop` → `main` via PR after review.
2. Import `Anmol-debug-ux/Campus-innovaation-lost-and-found` into Vercel (no Google Maps env vars needed!).
3. Add the Firebase/session variables from `.env.example` and verify `/api/health`, `/`, `/explore`, `/report/lost`, and live marker interactions with real approved reports.
