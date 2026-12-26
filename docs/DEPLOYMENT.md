# LostLink — Deployment Guide (Firebase + Google Maps + Vercel)

> **Current Status:** Documentation ready. Do **not** deploy until a dedicated LostLink Firebase project is created, environment variables are configured in Vercel, and Phase 10 verification passes.

---

## 1. Dedicated Firebase Project Setup

> Important: During initial verification, existing Firebase projects `attendly-d2b67` and `mantrastra-assessment-portal` were detected on the CLI account. **Do not reuse those projects for LostLink.**

1. Create a new Firebase project (e.g., `lostlink-mmmut-prod`, and optionally `lostlink-mmmut-dev`).
2. Enable services:
   - **Authentication:** Email/Password, Phone (for student OTP; configure test numbers in dev only), MFA recommended for Admin/Super Admin.
   - **Cloud Firestore:** Native mode, region **`asia-south1` (Mumbai)**.
   - **Cloud Storage:** Default bucket, region **`asia-south1` (Mumbai)**.
   - **Cloud Functions (v2):** Requires Blaze plan for external APIs/Cloud Functions v2 (confirm budget alert).
   - **Cloud Messaging (FCM):** Generate Web Push VAPID key pair.
   - **App Check:** Register Web app with reCAPTCHA Enterprise or v3.
3. Register a Web App in Firebase Console to obtain `NEXT_PUBLIC_FIREBASE_*` identifiers.
4. Generate a Service Account key **only** for local/Vercel server env vars (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) — **never commit the JSON file to Git**.
5. Set Authorized Domains in Firebase Authentication:
   - `localhost`
   - `*.vercel.app` (preview deployments)
   - Production custom domain (when configured)

---

## 2. Google Maps JavaScript API Setup

1. Enable **Maps JavaScript API** in the Google Cloud project.
2. Create an API key restricted by:
   - **Application restriction:** HTTP referrers (`http://localhost:3000/*`, `https://*.vercel.app/*`, production domain).
   - **API restriction:** Maps JavaScript API only.
3. Optional: Create a **Map ID** (Vector map) if enabling experimental tilt/3D mode (`NEXT_PUBLIC_ENABLE_3D_MAP=true`). Verify coverage for Gorakhpur before enabling by default; keep 2D/Satellite fallback active.

---

## 3. Vercel GitHub Integration

1. Sign in to Vercel and click **Add New → Project**.
2. Import GitHub repo: `Anmol-debug-ux/Campus-innovaation-lost-and-found`.
3. Configure:
   - **Framework Preset:** Next.js
   - **Production Branch:** `main`
   - **Preview Deployments:** Automatic for `develop` and all Pull Requests (including `feature/backend-core` and `feature/lost-found-workflows`).
   - **Build Command:** `npm run build`
   - **Install Command:** `npm ci`
4. Add environment variables in **Project Settings → Environment Variables** (see `.env.example`):
   - **Public (`NEXT_PUBLIC_*`)**: safe browser identifiers + campus config (`NEXT_PUBLIC_CAMPUS_LAT=26.7306`, `NEXT_PUBLIC_CAMPUS_LNG=83.4333`).
   - **Server-only (NEVER `NEXT_PUBLIC_`)**: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_WEB_API_KEY`, `INTERNAL_HMAC_SECRET`, `OTP_HASH_PEPPER`, optional `UPSTASH_REDIS_REST_URL`/`TOKEN`.
   - Separate Preview (dev Firebase project) from Production (prod Firebase project).

---

## 4. Firebase Rules, Indexes & Functions Deployment

Once `.firebaserc` points to the dedicated LostLink project:

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage:rules --project <LOSTLINK_PROJECT_ID>
firebase deploy --only functions --project <LOSTLINK_PROJECT_ID>
```

---

## 5. Production Verification Checklist

- [ ] Vercel build log confirms green deployment on `main`.
- [ ] HTTPS URL reachable; security headers present (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security`).
- [ ] `/api/health` returns `{ ok: true }`.
- [ ] No secrets appear in browser bundle (`NEXT_PUBLIC_*` audit).
- [ ] Student login, visitor email verification, Admin RBAC, and public item privacy tested against production/staging.
- [ ] Rollback target (previous Vercel deployment) noted.
