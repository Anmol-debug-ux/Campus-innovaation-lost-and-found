# Contributing to LostLink

Welcome to **LostLink** (MMMUT Gorakhpur). To keep backend security intact and prevent merge conflicts between parallel workstreams, follow every rule below.

## 1. Branch Model

- **`main`**: Production-ready code only. Never push directly to `main`.
- **`develop`**: Integration branch. All feature PRs target `develop`.
- **`feature/backend-core`**: Project Owner branch (Firebase foundation, auth, RBAC, rules, server core, architecture).
- **`feature/lost-found-workflows`**: Teammate branch (item reports, explore/search UI, claims, handover, map UI, abuse reports).

Create the teammate branch from the latest `develop`:

```bash
git fetch origin
git checkout -b feature/lost-found-workflows origin/develop
```

## 2. Non-Negotiable Rules

1. **No force-push** on `main`, `develop`, or shared branches (`git push --force` is prohibited).
2. **Never overwrite teammate work.** Always pull/rebase carefully on your own branch and review diffs before pushing.
3. **Never commit secrets** (`.env.local`, Firebase service account JSON files, private keys, unrestricted API keys).
4. **Never trust client-supplied roles or ownership flags.** All privileged actions execute server-side with verified Firebase ID tokens / session cookies and Custom Claims.
5. **Respect file ownership.** Check `.github/CODEOWNERS` and [docs/TEAM_WORKFLOW.md](./docs/TEAM_WORKFLOW.md) before editing files outside your scope.
6. **Contract-first changes.** If you need a field added or changed in `src/types/` or `docs/API_CONTRACT.md`, open a small proposal issue/PR or coordinate with the Project Owner before implementing dependent code.
7. **No auto-merge without explicit Project Owner approval.**

## 3. Commit Convention

Use Conventional Commits:

- `feat(auth): add normalized roll-number login route`
- `feat(items): add lost/found report creation form`
- `fix(map): fall back to 2D satellite mode when 3D tiles unavailable`
- `docs(api): document claim verification response codes`
- `test(rules): add unauthorized private-item read test`
- `chore(repo): configure eslint and prettier`

## 4. Pull Request Checklist

Before opening a PR to `develop` (or promoting `develop` → `main`):

- [ ] Targets the correct base branch (`develop` for features, `main` for approved releases).
- [ ] Stays strictly within assigned file-ownership paths (or documents approved cross-boundary edits).
- [ ] Uses shared interfaces from `src/types/` and matches `docs/API_CONTRACT.md`.
- [ ] Never exposes roll numbers, phone numbers, hidden identifying details, or exact private coordinates in public API responses or client state.
- [ ] No hardcoded secrets, mock tokens, or disabled security checks.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build`, and relevant tests pass (attach actual output; never fabricate results).
- [ ] Mobile and desktop responsive layout verified for UI changes.
- [ ] Documentation (`PROJECT_PROGRESS.md`, `CHANGELOG.md`, `TEST_REPORT.md`) updated when behavior or milestones change.
- [ ] Wait for explicit Project Owner review and approval before merging.

## 5. Reporting Security Issues

If you discover a data exposure, role bypass, or leaked credential, stop pushing to public branches and notify the Project Owner immediately so credentials can be rotated and rules hardened.
