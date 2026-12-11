# PROMORA Branch Integration Report

Date: 2026-12-08 · Integration branch: `arena/05371413-promora` (PR #1 → `main`, unmerged)
Rules honored: no merge into `main`, no Production deploy, no force-push, no payment/Stripe changes, no publishing cron activation.

## Remote state inspected (2026-12-08)

| PR | Head branch | Base | Head SHA | Merge-base with PR #1 branch | Ahead/behind vs PR #1 | Files changed | Overlap with PR #1 changes |
|---|---|---|---|---|---|---|---|
| #1 | `arena/05371413-promora` | `main` | `67c001f` (+ integration commits below) | — | — | — | — |
| #11 | `arena/global-cinematic-public-pages` | PR #1 branch | `1d42c46` | `afc40ba` | +15 / −21 | 8 | 6 |
| #14 | `audit/fix-media-tenant-isolation-rebased` | PR #1 branch | `2518a261d` | `d655f77` | +20 / −11 | 15 | 1 (`public/_redirects`) |
| #12 | `fix/media-render-input-hardening` | PR #1 branch | `7b91dd960` | `44a3362` | +11 / −16 | 9 | 3 |
| #7 | `feature/admin-unlimited-entitlements` | `main` | `237bd332a` | `5877442` (`main`) | +374 / −44 | 135 | 46 |
| #8 | `feature/ai-generation-storage-persistence` | PR #7 branch | `5ca35be57` | `5877442` | +384 / −44 | 137 | 46 |
| #9 | `feature/ai-agent-video-completion-v2` | PR #8 branch | `3fd0b189b` | `5877442` | +529 / −44 | 148 | 48 |
| #6 | `feature/preview-auth-browser-smoke` | `main` | `097ff3972` | `5877442` | +332 / −44 | 121 | 46 |
| #2 | `preview/promora-rebuild` | `main` | `093ad60e9` | `5877442` | +196 / −44 | 84 | 45 |

Correct integration order by ancestry: **#14 → #12 → #11 (partial)** onto the PR #1 branch;
the #7→#8→#9 stack (plus #6/#2) is a parallel implementation on `main` and cannot be merged
wholesale (see below).

## Integrations performed on this branch

### 1. PR #14 merged (`ce05cf0`)
`git merge --no-ff origin/audit/fix-media-tenant-isolation-rebased` — clean merge, zero
conflicts (sole overlapping file `public/_redirects` was already deleted on both sides by
the Workers SPA-assets configuration). Brought in:
- Migration `005_media_storage_tenant_isolation.sql` (additive `NOT VALID` check constraint:
  media storage keys must be prefixed by the owning workspace UUID).
- Render-service upload hardening (512 MiB total-upload cap) and Edge Function hardening.
- Dependency upgrades (`package.json`/lockfile; `npm audit` = 0 vulnerabilities after `npm ci`).
- `.github/workflows/audit-security-build.yml` CI.
- Security tests 34→35, Edge Function tests 14→15. All passing post-merge.

### 2. PR #12 ported manually
PR #12 was based on `44a3362`, predating the shared validators (`def392c`) and the PR #14
merge, so it was ported rather than merged:
- New `supabase/functions/_shared/render-input.mjs`: strict allow-list validation/normalization
  of render settings (transition, aspect, filter ranges, colors, positions, volumes, text
  overlay, caption style/text) before anything reaches FFmpeg's filter-graph parser.
  `ai-render` now sends only normalized settings/captions to the renderer.
- New `server/render-service/input-safety.mjs`: deterministic server-owned upload filenames;
  multipart field names can no longer become filesystem paths/extensions; unknown/duplicate
  fields rejected. PR #14's 512 MiB cap retained alongside.
- Tests: `render-input.test.mjs` (functions suite 18/18), `input-safety.test.mjs`
  (render suite 7/7 with real FFmpeg MP4/WebM probe validation).

### 3. PR #11 partially ported (auth cinematic treatment only)
PR #11's `.marketing-page`/`.app-cinematic` wrapper-class system is superseded on this branch
by the global glass system (`5e3b6ae`); its tip is *behind* HEAD on `VideoEditor.tsx`
(lacks caption re-timing/storageKey fixes) and `App.tsx` (different lazy-loading), so a
wholesale merge would regress functionality. Its self-contained authentication treatment
was ported verbatim (`.auth-cinematic` CSS + two class additions in `Auth.tsx`), verified
by Chromium captures of `/login` at 1440px and 390px. PR #11's Workers-preview commits are
already superseded by the `previews:{}` configuration merged earlier on this branch
(`f1a102a`), which made the `promora-preview` build pass.

## Not integrated: PR #7 / #8 / #9 stack (+ #6, #2) — preserved untouched

These branches carry a **parallel timestamped migration history**
(`20261206200458_initial_schema.sql`, `..._security_hardening.sql`, `..._rls_helper_isolation.sql`,
`..._workspace_four_role_rbac.sql`, `..._atomic_ai_credit_consumption.sql`,
`..._meta_oauth_sessions.sql`, …) that re-creates the same schema as this branch's
`001`–`003` with different object definitions, plus parallel Edge Functions
(`ai-agent`, `ai-generate`, `media-storage`, `meta-oauth`, `publishing-worker`,
`workspace-invite`), an `AdminEntitlements` page, and their own CI/integration tests.
Merging them would collide on migrations, RPCs, and components across ~46 overlapping files.

Their work is preserved on their branches (nothing deleted, no force-push). Recommended
future porting order, one feature per batch with schema reconciliation first:
1. Admin entitlements/feature overrides (additive tables + gating UI).
2. Four-role RBAC (schema + RLS + workspace UI) — conflicts with current `profiles.role` model; needs design decision.
3. Meta OAuth sessions + `meta-oauth`/`publishing-worker` functions (needs Meta credentials; cron stays disabled).
4. Browser/integration test suites (valuable; need CI secrets for hosted Supabase).

Note: this branch already implements native equivalents of the stack's core pipeline
(credit RPCs with idempotent debit/refund, generation-job ledger `004`, private media
storage with workspace-prefixed keys, Edge Functions with server-side secrets), verified
by the local suites below.

## Verification after integration (2026-12-08, this branch)

- `npm ci` from lockfile; `npm audit --omit=dev`: **0 vulnerabilities**
- TypeScript: **PASS** · Production build: **PASS**
- Media: 14 pass / 0 fail / 3 skipped (live providers) · Auth: 26/0/7 (live staging)
- PostgreSQL security/RLS (PGlite): **35/35** · Edge Functions: **18/18** · Render (real FFmpeg): **7/7**
- ESLint: **not configured** in this repo (no config file) — not claimed as passing.
- Cloudflare: `promora-preview` build **PASS**; Production `promora` service still fails
  dashboard-side (not deployed by this integration, per rules).

## Final branch structure

- `main` — untouched.
- `arena/05371413-promora` (PR #1) — integration target; contains PR #14 merge, PR #12 port,
  PR #11 auth port, plus all prior PR #1 work.
- PR #12 / #11 / #14 branches — preserved; their content is now integrated above
  (PRs will show empty diffs against the PR #1 branch; close or keep at maintainer discretion).
- PR #7/#8/#9/#6/#2 stacks — preserved untouched for per-feature porting batches.
