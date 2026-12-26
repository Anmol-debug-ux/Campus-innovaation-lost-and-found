# LostLink — Uploaded Frontend Audit (`lostlink-frontend.zip`)

Initial **Phase 9 (Steps 1–3)** inspection of the uploaded `lostlink-frontend.zip` (31,659 bytes, 34 entries) conducted during Phase 1–2 setup.

> **Decision:** The archive is a clean, minimal UI wireframe/MVP with **zero backend code** and **no Firebase/Maps SDKs**. It was **not** blindly copied over the repository root during Phase 1–2 so that architecture, branch structure, and typed contracts stay clean first. It will be integrated into `src/` in a controlled step after repository scaffolding.

---

## 1. Folder Structure Found

```text
lostlink-frontend/
├── .env.example
├── .gitignore
├── README.md
├── next-env.d.ts
├── package.json
├── package-lock.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
├── lib/
│   └── data.ts                        # Mock in-memory ItemRepository
├── components/
│   └── ui.tsx                         # Nav, Badge, ItemCard, MapView (placeholder grid)
└── app/
    ├── globals.css
    ├── layout.tsx
    ├── page.tsx                       # Landing page
    ├── explore/page.tsx               # Search/filter UI
    ├── item/[id]/page.tsx             # Item detail + mock claim form + naive matches
    ├── report/[type]/page.tsx         # Lost/Found form (partial fields)
    ├── login/[role]/page.tsx          # Role login stub
    ├── dashboard/page.tsx             # Student tabs stub
    └── admin/[role]/page.tsx          # Unprotected demo admin table
```

---

## 2. Dependencies Reviewed

| Package | Version | Assessment |
| --- | --- | --- |
| `next` | `^15.5.9` | Keep (App Router; check latest 15.5.x security patch on install) |
| `react` / `react-dom` | `^19.2.3` | Keep |
| `lucide-react` | `^0.469.0` | Keep for crisp lightweight icons |
| `typescript` | `^5.7.2` | Keep (`strict: true`) |
| `tailwindcss` | `^3.4.17` | Keep (extend `content` paths for `src/**`) |
| `postcss` / `autoprefixer` | `^8.4.49` / `^10.4.20` | Keep |
| **Missing** | — | `firebase`, `firebase-admin`, `zod`, `@googlemaps/js-api-loader` (or `@vis.gl/react-google-maps`), `eslint`, `eslint-config-next`, `vitest`, `@firebase/rules-unit-testing`, optional `@upstash/ratelimit` |

---

## 3. Design System Worth Preserving

- **Brand palette:**
  - `navy`: `#0B1730`
  - `paper`: `#F7F5EF`
  - `cyan`: `#35C3E8`
  - `blue`: `#2457D6`
- **Typography:** `Bricolage Grotesque` (headings) + `Figtree` (body) — migrate from CSS `@import url(...)` to `next/font/google` for better LCP and zero render-blocking external CSS.
- **Visual motif:** Luggage-tag `.tag` card style (`rounded-r-xl rounded-l-[2rem]` with punched eyelet dot) — distinctive and well suited to LostLink.

---

## 4. Issues & Gaps Identified (Must Fix During Integration)

| Severity | File | Issue | Planned Fix |
| --- | --- | --- | --- |
| High | `app/admin/[role]/page.tsx` | Zero access control; client-side state only | Server-verified session + RBAC guard; split `/admin` and `/superadmin` |
| High | `app/admin/[role]/page.tsx` vs `app/login/[role]/page.tsx` | Role slug mismatch: login uses `superadmin`, admin page checks `role === 'super'` | Standardize route `/superadmin` and login slug `superadmin` |
| High | `lib/data.ts` | Synchronous in-memory array (`status: 'pending' \| 'approved' \| 'claimed'`), resets on reload | Replace with async `ItemRepository` backed by Firestore/API + full status enum (`src/types/item.ts`) |
| Medium | `app/report/[type]/page.tsx` | Time, photo, identifying details, and custody/contact fields lack `name` attributes and aren't saved | Wire Zod-validated form submitting to `POST /api/items` + Storage upload flow |
| Medium | `app/report/[type]/page.tsx` | `URL.createObjectURL(f)` never revoked (memory leak) | Add `useEffect` cleanup calling `URL.revokeObjectURL` |
| Medium | `app/item/[id]/page.tsx` | Naive match filter checks only `category === item.category`; claim form has no backend call | Connect to `GET /api/matches/[itemId]` and `POST /api/claims` |
| Medium | `components/ui.tsx` | `MapView` is a 6-button placeholder grid | Extract to `src/components/map/CampusMap.tsx` wrapping Google Maps JS API + keep button grid as accessible no-key fallback |
| Low | `app/globals.css` | Google Fonts loaded via `@import url(...)` | Switch to `next/font/google` in `src/app/layout.tsx` |
| Low | Root | Missing `next.config.ts`, `eslint.config.*`, `test` scripts | Add during scaffolding |
| Missing | — | Claim chat, handover & receipt confirmation, saved items, profile, security/OTP settings, notification preferences, user management, abuse reports, email verification, audit logs | Build per `docs/ARCHITECTURE.md` and `docs/TEAM_WORKFLOW.md` |

---

## 5. Integration Plan (Controlled, Non-Destructive)

1. Scaffold Next.js 15 + TypeScript + Tailwind + ESLint in `src/` on `feature/backend-core` while preserving the Navy/Paper/Cyan/Blue theme tokens and `.tag` motif.
2. Port **owner-owned** shell/auth/admin views (`layout.tsx`, `globals.css`, `ui/Nav`, `ui/Badge`, `login`, `dashboard`, `admin`, `superadmin`) and wire to real Firebase Auth + API routes.
3. Hand off **teammate-owned** workflow views (`explore`, `item/[id]`, `report/[type]`, `components/items`, `components/map`) cleanly aligned to `src/types/` and `docs/API_CONTRACT.md` (with `CampusMap` fallback).
4. Delete mock `lib/data.ts` only once Firestore repositories & API routes pass Phase 10 checks.
