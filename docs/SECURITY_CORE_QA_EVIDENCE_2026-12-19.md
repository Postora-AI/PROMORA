# PROMORA Security, Core & QA Evidence Report — 2026-12-19

Scope: read-only audit of open Draft PRs #47, #58, #59, #60, #62 and #65. No merge, production, main, Stripe, hosted database, storage policy, secrets, or provider changes were made.

## Executive result

- **Release/security sign-off: BLOCKED.** PR #47 documents a live Staging Storage UPDATE policy that allows an authenticated non-client workspace member to update an existing matching `workspace-media` object without a media-validation-state predicate.
- **$0-only provider guard: PASS at static/CI level on PR #62.** All six provider-backed endpoints are hard-disabled until a genuinely unlimited, quota-free provider is verified. This does not establish a usable free AI generation provider.
- **Workspace/RLS and build CI: PASS for the listed successful runs**, within their stated test scope. PGlite snapshots are not a complete hosted Supabase clone.
- **Real hosted Storage API / Preview E2E: NOT VERIFIED.** The Storage integration suite is opt-in and skips unless disposable-target and explicit-write approvals plus isolated credentials are supplied.
- **PR #58: BLOCKED** by merge conflict and no workflow run for its current head.
- **PR #60 and #65: preserve both.** Their branches diverged and both touch VideoEditor/media foundations; do not wholesale-rebase or overwrite one with the other.

## Current PR heads and CI evidence

| PR | Head SHA | Result |
|---|---|---|
| #47 AI backend compatibility | `c493d73d06f299bdcb6c396e004f3c2b82751143` | 3/3 workflows passed: Audit Security and Build (50111680733), Workspace Access Tests (50111680741), Workspace Auto-Provisioning (50111680774). |
| #58 free-only guards (older) | `720da8c4e19ba964bcdde91c8af62f6d98d6431a` | Mergeable=false; no pull_request workflow runs found for this head. |
| #59 Product Guide / Music Studio | `b5d05d3fa6a5d276dd76783f9ac8a1f12c05722c` | 2/2 passed: Audit Security and Build (50067420121), Workspace Access Tests (50067420125). |
| #60 mixed-media timeline | `acf097f41243f57613fa9d0ff46f101c2c0fb5b0` | 4/4 passed: Workspace Access (50096318656), AI Staging Adapter Contract (50096318712), AI Staging Runtime Snapshot (50096318670), Chromium image upload / Browser Export acceptance (50096318702). |
| #62 free-only guards (newer candidate) | `62e4c5360927f3939fe8947f54ee91f745a91f18` | 3/3 passed: AI Staging Runtime Snapshot (50073215354), Workspace Access (50073215818), AI Staging Adapter Contract (50073215433). |
| #65 still-image timeline | `38b1debce0c65daf4e2f04451c427b1eac5b2933` | 2/2 passed: Workspace Access (50112010182), Chromium still-image + video Browser Export acceptance (50112010240). |

## Confirmed security finding — Storage UPDATE

Evidence:
- `tests/fixtures/staging-ai-runtime.sql` defines `workspace_media_update` on `storage.objects`. Its USING and WITH CHECK predicates constrain the bucket, folder/key shape, workspace membership and non-client role, but do not require the linked media inspection to be pending.
- `tests/functions/staging-ai-runtime.test.mjs` contains a regression named “Staging Storage UPDATE policy permits replacement of validated media until the policy is removed”. It demonstrates that the fixture's authenticated member can update metadata on an existing validated object; after dropping only the UPDATE policy, the same update affects zero rows.
- The PR #47 description records a read-only live Staging catalog review finding the same policy shape. The PR's own notes correctly state that PGlite does not emulate the Storage HTTP API.
- `docs/STAGING_STORAGE_UPDATE_POLICY_REMEDIATION.sql` is documented as disposable-only and has not been executed on Hosted Staging.

Impact:
- A matching authenticated non-client workspace member may be able to replace/update an existing validated Storage object through an API path that requires Storage UPDATE permission, depending on the real Storage API request semantics.
- The inspected media-storage and AI generation Edge Function write paths use fresh keys and `upsert: false`; that reduces risk for those paths but does not prove every frontend, legacy caller or external client avoids direct UPDATE/upsert.

Required closure evidence:
1. Run `tests/storage/storage-api.integration.test.mjs` against an isolated local or disposable Supabase clone only.
2. Verify signed upload + completion, replay rejection, direct overwrite/upsert rejection on a validated key, signed download and byte-for-byte preservation.
3. Verify app-facing replace/version behavior creates a new media asset/key and leaves the previous validated object intact.
4. Verify cleanup and non-member/client denial.
5. Only then prepare a separately reviewed migration/policy change. Do not apply the candidate SQL to Hosted Staging or Production without explicit approval.

A GitHub review comment was posted on PR #47 (review ID 6425021944). A formal REQUEST_CHANGES review could not be submitted because GitHub does not permit the authenticated PR author to request changes on their own PR.

## $0-only provider boundary

PR #62's `tests/functions/free-only-provider-guards.test.mjs` asserts the hard-false verification guard and early disabled response for:
- AI Agent
- Image generation
- Image editing
- Video generation
- Speech transcription
- Server rendering

This is a safe fail-closed boundary, not evidence that any live AI provider is free, unlimited or enabled. Keep all provider generation disabled until a genuinely $0, quota-free route is independently verified and explicitly approved. Browser/local export remains distinct from paid server rendering.

## Branch overlap / preservation

- #58 and #62 both modify the six provider-backed Edge Function entry points and the free-only guard tests. GitHub compare reports the branches diverged: #62 is 34 commits ahead and 8 behind #58. Prefer #62 as the newer candidate for further work; do not merge #58 wholesale over it.
- #60 and #65 both modify `src/pages/VideoEditor.tsx`, `src/lib/media.ts`, `src/lib/mediaEngine.ts` and media tests. Their branches diverged: #65 is 18 commits ahead and 26 behind #60. Preserve #60's upload/Browser Export/CORS acceptance work and #65's still-image timeline work; reconcile file-level changes, not whole branches.

## Limits of this audit

- CI pass results prove only the named workflow jobs on the listed commit SHAs.
- PGlite provides useful PostgreSQL/RLS contract regression but is not the hosted Supabase/PostgREST/Storage HTTP runtime.
- The real Storage integration test is gated by `PROMORA_STORAGE_TEST_DISPOSABLE=true`, `PROMORA_STORAGE_TEST_ALLOW_WRITES=true`, isolated project identifiers and credentials. No such disposable target/credentials were available to this audit; therefore no real Storage API pass is claimed.
- No hosted RLS, Storage API, live provider, paid API, Preview deployment or browser session was exercised by this audit.

## Final disposition

- #47: CI green; security finding remains a release blocker pending disposable Storage API evidence.
- #58: leave unmerged; resolve/close only after comparing against #62.
- #59: CI green; Preview/user-facing E2E remains separate.
- #60: CI green; preserve its browser acceptance and CORS/Storage coverage.
- #62: best current free-only guard candidate; CI green, provider generation remains disabled.
- #65: CI green; preserve still-image timeline changes and reconcile with #60 at file level.

No PR was merged and no protected or hosted environment was modified.


## Arena QA update (user-provided, 2026-12-19)

The following additional results were supplied by Arena after the initial audit. The underlying Arena workspace logs were referenced as `docs/qa-browser-e2e-evidence/pr60-chromium.log`, `pr65-chromium.log` and `REPORT.md`, but were not pushed or otherwise made available in this repository at the time of this update. Treat these as reported results, not independently reproducible repository artifacts.

- **PR #60 — limited PASS:** isolated Chromium checks reportedly passed PNG validation, timeline export and decoded image-frame verification.
- **PR #65 — limited PASS:** isolated Chromium checks reportedly passed image/video WebM export and decoded-frame verification.
- **PRs #47, #58, #59, #62 and #63 — BLOCKED:** full Preview/browser E2E was not independently completed.
- **Auth, four-role workspace isolation and real Storage CRUD — BLOCKED:** no safe isolated backend and test accounts were confirmed; mocks were not counted as real integration passes.
- **Conflict confirmation:** Arena reports direct merge-tree simulation conflicts for #58/#62 and #60/#65. No implementation was overwritten and no conflict-resolution PR was created.
- **Environment safety:** Arena reports no paid API/credits, hosted changes, push, deployment or PR merge.

These limited Chromium checks do not clear the Storage UPDATE security finding or establish full Preview, authentication, role-isolation or hosted Storage acceptance. Required closure evidence remains unchanged: a disposable Supabase Storage API run plus independently reproducible Preview/browser E2E on exact PR head SHAs. Obtain the Arena logs/report in a committed evidence branch before treating the reported checks as repository-verifiable artifacts.


## Arena local-only QA follow-up (2026-12-19, comment 7871251610)

Arena reports limited Chromium checks against exact local heads: #47, #58, #62 and #63 passed a demo Image Studio disabled/unsigned-request UI check with nonlocal requests blocked; #59 passed local Product Tour heading/navigation and Music Studio unavailable-button/guidance checks. Arena reports the scripts/evidence committed locally on `arena/ed2d6669-promora` at `9bd5658` (and references `e99a954` in its status update), but not pushed because Cloudflare Preview/Production isolation has not been verified.

These are **limited local UI checks only**, not Preview sign-off or backend enforcement evidence. They do not establish real authentication, four-role isolation, Storage CRUD, HyperFrames render acceptance, or actual HTTP overwrite behavior. The Storage UPDATE policy concern remains unresolved, but an actual HTTP overwrite exploit is **not proven**. Pairwise conflicts #58/#62 and #60/#65 remain unresolved. No hosted writes, paid providers, credits, deployments or merges were reported.

**Next closure items:** verify Preview/Production isolation before any evidence push; obtain full Preview E2E; execute real Auth/role/Storage CRUD against a disposable isolated backend; complete HyperFrames acceptance; reconcile the two conflicting PR pairs file-by-file. Keep the current fail-closed provider guards and do not alter hosted Storage policies without verified evidence and approval.


## Arena next-task follow-up (2026-12-19; local commit 46b4ca2c16e435430bc348181059a5bafefd508a)

Arena reports the following additional local-only evidence:
- **HyperFrames — limited PASS:** produced a local H.264 MP4; 15 unit tests passed. Editor integration remains unverified.
- **#58/#62 — partial PASS:** a scratch conflict-file candidate passed six static guard tests. This is not full branch reconciliation and does not establish the reconciled PR is correct.
- **Test planning — PASS:** isolated Auth and Storage test plans documented at `docs/qa-browser-e2e-evidence/next-task/ISOLATED_TEST_PLAN.md`; results at `docs/qa-browser-e2e-evidence/next-task/RESULTS.md`.
- **PENDING:** full #58/#62 reconciliation; #60/#65 reconciliation and reconciled Chromium tests; real Auth, four-role isolation and Storage CRUD/overwrite tests; HyperFrames editor integration.
- **FAILED:** no new product failure confirmed. Storage UPDATE concern is not fixed and has not been validated against the real Storage API.
- **Environment blocker:** no verified disposable Supabase stack; Docker socket unavailable; Preview/Production isolation remains unverified. No push or deployment was performed.

Arena's estimated progress is 35% complete / 65% remaining. These results are user-provided and the local paths/commit have not been independently fetched from GitHub; treat them as reported local evidence, not remotely verified artifacts. Preserve the no-hosted-write/no-push boundary until isolation is verified.


## Follow-on repository verification (2026-12-19)

GitHub branch/PR state rechecked:
- PR #72 remains open Draft, head `c0fcf906fe17f5b8a49a40ef1ab2c4fb58ad16bc`, base PR #47's feature branch, GitHub reports mergeable. Its evidence is documentation-only; it does not resolve product/security blockers.
- PR #47 remains open Draft and GitHub reports mergeable. The Storage UPDATE concern remains a documented security gate, not a proven HTTP exploit.
- PR #58 remains open Draft and GitHub reports non-mergeable. PR #62 remains open Draft and mergeable. Compare #58 → #62: diverged, #62 is 34 commits ahead and 8 behind; changed files include six AI provider Edge Functions, free-only guard tests, media/UI compatibility and storage integration tests. Do not force-push or auto-close #58; retain #62 as the newer integration candidate and reconcile unique #58 changes file-by-file.
- PR #60 and #65 both remain open Draft and GitHub reports each individually mergeable against the shared base. Compare #60 → #65: diverged, #65 is 18 commits ahead and 26 behind. Shared touched files include `src/lib/media.ts`, `src/lib/mediaEngine.ts`, `src/pages/VideoEditor.tsx`, and `tests/media/media.test.mjs`; #65 also adds the mixed-media image-timeline browser workflow/test. Individual PR mergeability does not prove the combined diff is conflict-free. Preserve both sets of functionality and reconcile in an isolated feature branch before proposing a combined PR.

No code-level merge/reconciliation was attempted because the current available GitHub operations expose branch/file contents but not a safe isolated full-repository test runner; the user's Arena report states its local working tree and Docker/Preview isolation are unavailable. Do not claim conflict resolution or E2E completion based on compare metadata.


## Latest PR #72 verification correction (2026-12-19)

A fresh GitHub fetch confirms PR #72 is still open and Draft, and currently reports `mergeable=true`. Its actual current head is `39c794e4e8f6cfd794536219bbada97a350bd580` (not the older `c0fcf906...` value recorded in the preceding follow-on note). The current head has one successful `pull_request` workflow: Workspace Access Tests, run 50516730348.

Cloudflare's PR comments report that the `promora-preview` Worker deployed this commit successfully to `https://c60d4ec1-promora-preview.jawadazimkhan.workers.dev`. A separate Worker named `fix-signup-welcome-cinematic-transition` reported a failed build for the same commit; this does not negate the reported successful `promora-preview` deployment. The deployed preview is not a substitute for the pending application-level browser/auth/storage E2E checks.

No merge, Production deployment, or hosted data change was performed.
