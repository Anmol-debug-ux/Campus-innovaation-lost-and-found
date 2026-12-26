## Summary

<!-- Briefly describe what this PR changes and why. -->

## Target Branch & Ownership

- [ ] Base branch is `develop` (or `main` for an approved release PR).
- [ ] Source branch follows naming convention (`feature/backend-core`, `feature/lost-found-workflows`, `fix/*`, `docs/*`).
- [ ] All modified files are within my assigned ownership scope in `docs/TEAM_WORKFLOW.md` (if not, list approved cross-boundary edits below).

## Contract & Security Checklist

- [ ] Uses shared types from `src/types/` and follows `docs/API_CONTRACT.md`.
- [ ] No client-supplied role/permission/status values are trusted on the server.
- [ ] No contact numbers, roll numbers, hidden ownership details, or exact private coordinates are exposed publicly.
- [ ] No secrets, `.env.local`, service account keys, or debug tokens committed.
- [ ] Input validation (Zod) and error handling follow project conventions.
- [ ] Relevant Firestore/Storage rule updates and tests included (if data model changed).

## Verification (Actual Results Only)

- [ ] `npm run typecheck`: <!-- pass / fail / not run (reason) -->
- [ ] `npm run lint`: <!-- pass / fail / not run (reason) -->
- [ ] `npm run build`: <!-- pass / fail / not run (reason) -->
- [ ] Unit / Rules / Integration tests: <!-- summarize actual command & result -->

## Screenshots / Notes

<!-- Attach desktop & mobile screenshots for UI changes. -->

## Approval Gate

> Do **not** merge automatically. Project Owner approval is required before merging.
