# Next Steps & Handoff Guide

## 1. Enable Services in New Firebase Project (`lostlink-mmmut-2026`)

Open Firebase Console for **`lostlink-mmmut-2026`** (do NOT use `attendly-d2b67` or `mantrastra-assessment-portal`):
1. **Cloud Firestore:** Enable API & create database (Native mode, **`asia-south1` Mumbai**).
2. **Authentication:** Enable **Email/Password** and **Phone** providers; add authorized domains (`localhost`, `*.vercel.app`, production domain).
3. **Cloud Storage:** Create default bucket in **`asia-south1`**.
4. **Service Account Key:** Project Settings → Service accounts → Generate new private key. Put `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` into local `.env.local` and Vercel Server Environment Variables (**never commit or paste in chat**).
5. **Cloud Messaging & App Check (optional for launch):** Generate Web Push VAPID key & reCAPTCHA v3 site key.
6. **Deploy rules & indexes:**
   ```powershell
   firebase deploy --only firestore:rules,firestore:indexes,storage:rules --project lostlink-mmmut-2026
   ```

## 2. Optional Google Maps Key (for Live 2D/Satellite Map)
- Create a key restricted to **HTTP referrers** + **Maps JavaScript API only** (or prototype with the free Maps Demo Key: `https://mapsplatform.google.com/maps-demo-key`).
- Place it in `.env.local` and Vercel as `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (and optional `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`).

## 3. Deploy via Vercel (Your Account)
1. Import `Anmol-debug-ux/Campus-innovaation-lost-and-found` in Vercel.
2. Production branch: `main` (merge `feature/backend-core` → `develop` → `main` via PR after review).
3. Add all variables from `.env.example` (keep server secrets non-`NEXT_PUBLIC_`).
4. Verify `/api/health`, security headers, auth flows, and privacy checks on the live Vercel URL.
