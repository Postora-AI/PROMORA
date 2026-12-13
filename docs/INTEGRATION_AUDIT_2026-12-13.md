# PROMORA Integration Audit — Staging-Compatible Porting Plan

Date: 2026-12-13

## Scope and safety boundary

This report records a read-only review of the connected non-production Supabase project `postora-ai-rls-test`, the current GitHub PR graph, PR #47, and the deployed AI Edge Function inventory.

- No Production resource, `main` branch, payment/Stripe configuration, database row, migration history, Storage bucket, or provider setting was changed.
- No hosted migration or Edge Function deployment was performed.
- No Gemini, Meta, Dropbox, image, or video provider request was made.
- Secret values were not requested or read.
- All AI generation paths remain subject to exact-true server-side gates; Image and Video additionally require their independent feature gates.

## Repository lineage finding

The connected test database's timestamped migration history follows the lineage represented by PR #6 (`feature/preview-auth-browser-smoke`), not the alternate numbered `001–007` migration lineage used by PR #1 / PR #17 / PR #47.

PR #6 is still a Draft PR targeting `main`. It is used here only as a source baseline. This audit branch was created from PR #6's feature-branch head `097ff3972db7e99c5346d4279390de31060bcc27` and targets that feature branch; it does not target `main`.

GitHub commit comparison reports substantial divergence:
- PR #6 branch vs PR #17 branch: `diverged` (241 commits ahead on the PR #17 side and 332 behind relative to the comparison base).
- PR #6 branch vs PR #1 source branch: `diverged` (107 commits ahead on the PR #1 side and 332 behind relative to the comparison base).

These are not safe whole-branch merge candidates. Port reviewed files and tests selectively; do not merge entire branch histories or replay migrations by filename alone.

## Read-only Staging schema observations

The project is `ACTIVE_HEALTHY`. Catalog inspection found:
- 4 workspaces and 4 workspace memberships.
- 2 rows in `ai_generation_requests`.
- 1 row in `ai_credit_transactions`.
- A private `workspace-media` bucket with a 50 MiB limit and explicit MIME allow-list.
- Existing `ai_tasks`, `media_assets`, `media_asset_inspections`, `workspace_entitlements`, and `user_entitlements` tables.

Workspace roles are `workspace_owner`, `workspace_admin`, `workspace_member`, and `workspace_client`. The live RLS policies call helper functions in the `private` schema, including `private.is_workspace_member(uuid)`; the corresponding `public.is_workspace_member(uuid)`, `public.is_workspace_client(uuid)`, and `public.is_workspace_admin(uuid)` functions are absent in the inspected project.

### AI credit and request contracts

The live `ai_credit_transactions` table contains `request_id`, `reverses_transaction_id`, `usage_amount`, and `subject_user_id`; it does not contain the `kind` or `idempotency_key` columns assumed by PR #47's foundation-compatibility migration.

The live project does not expose `public.spend_credits(uuid, integer, text, text)` or `public.credit_balance_of(uuid)`.

The live `consume_workspace_ai_credits(uuid, integer, uuid, text)` is an invoker-scoped function returning `TABLE(transaction_id uuid, balance_after integer)`. The live `refund_workspace_ai_credits(uuid, text)` returns the same table shape as the PR #47 version, but its implementation must be reconciled before replacement.

The live `recover_stale_ai_generation_request(uuid, uuid)` returns `TABLE(recovered boolean, outcome text)`. PR #47 attempts to replace it with a `void` function. PostgreSQL does not permit `CREATE OR REPLACE FUNCTION` to change an existing function's return type.

The live `ai_generation_requests` table already exists with workspace/request uniqueness, actor ownership, a 64-character SHA-256 prompt-hash check, and pending/succeeded/failed states. `media_asset_inspections` also exists with additional `updated_at` and named constraints. These existing objects must be treated as canonical, not recreated from the alternate foundation.

### Entitlement and media contracts

The live project has `user_entitlements` and `workspace_entitlements`, but no `feature_entitlements`. The deployed Image and Video functions read user/workspace feature overrides; PR #47's current shared helper reads `feature_entitlements`. Porting that helper unchanged would fail closed with a database lookup error.

The live `workspace-media` bucket is already private and configured with the expected 50 MiB size limit and MIME allow-list. Do not recreate, rename, or widen it. Keep media authorization, signature validation, and signed-URL access aligned with the live `media_assets` and `media_asset_inspections` contracts.

## Deployed Edge Function inventory

Read-only function inventory:
- `ai-agent` v14 — `verify_jwt=false`; source performs manual bearer-token validation and checks the master AI gate. Its deployed source uses the user/workspace entitlement model.
- `ai-image-generate` v8 — `verify_jwt=false`; source performs manual bearer-token validation and requires master + Image-specific exact-true gates.
- `ai-video-generate` v11 — `verify_jwt=false`; source performs manual bearer-token validation and requires master + Video-specific exact-true gates.
- Legacy `ai-generate` v12 — `verify_jwt=true`; separately gated by `PROMORA_LEGACY_AI_GENERATE_ENABLED`.
- Legacy `ai-image-edit` v3 — `verify_jwt=false`; source performs manual bearer-token validation and is separately gated by `PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED`.
- `media-storage` is active with `verify_jwt=true`; its source also validates the user token and workspace membership.

Do not change `verify_jwt=false` on the three manually authenticated AI functions without preserving and testing their in-function JWT validation. No runtime secret values were read, so actual gate values cannot be certified from source inspection alone.

## PR #47 decision

PR #47 remains Open/Draft and is based on PR #17's `feature/workspace-context-foundation` branch. Its current CI head `56409fa3f4f1490d393f7e065a554b4ca1684104` has both Workspace Access Tests and Workspace Auto-Provisioning workflows passing; Security/RLS is reported as 65/65, with TypeScript and Production Build passing.

This is repository/CI evidence only. The PR #47 compatibility migration targets a different foundation contract and is not compatible with the connected Staging schema as written. Do not apply it to Staging or port it unchanged to the PR #6 lineage.

The exact PR #47 head is not independently tied to the current Cloudflare Preview deployment. Do not claim its Preview is verified until the deployed artifact is proven to correspond to that commit.

## Safe integration sequence

1. Keep PR #6's feature branch as the source baseline for the Staging-aligned backend; do not merge PR #6 into `main`.
2. Port PR #17's workspace context, authorization, and onboarding-related source/tests selectively. Reconcile helper names and policies with the existing `private.*` helper contract. Do not replay duplicate 006/007 migrations when equivalent timestamped migrations already exist.
3. Port PR #38/#41 Agent and Content UI/backend pieces only after matching the live `user_entitlements` / `workspace_entitlements`, credit RPC, request-ledger, and privacy-acknowledgement contracts.
4. Port Image/Video UI from PR #39 → #40 → #45 without enabling paid generation. Keep both independent Image/Video gates false under the $0-only policy.
5. Keep PR #46 Dropbox Vault separate; review its security and migration-number collision independently.
6. Add a disposable PostgreSQL fixture representing the actual Staging catalog lineage. Test migration preconditions, function return signatures, role helpers, RLS, idempotent debit/refund, stale recovery, media upload validation, and fail-closed provider gates against that fixture.
7. Run GitHub CI and verify a Preview deployment whose artifact is explicitly tied to the exact tested commit before calling any port complete.

## Current status

- Repository lineage audit: complete for the reviewed PR heads and migration lineage.
- Staging schema contract inventory: read-only pass complete for the objects listed above.
- PR #47 migration compatibility with this Staging project: blocked / incompatible as written.
- Safe porting into a PR #6-derived integration branch: pending.
- Live AI provider test and Google AI Studio billing/tier confirmation: pending user-side verification.
- Hosted migrations, deployments, merge, Production, and payments: unchanged.


## Selective Workspace Context port (audit branch)

A first, isolated source port from PR #17 has now been added to this PR #6-derived branch:
- `src/lib/workspaceContext.mjs` + `workspaceContext.d.mts`: pure membership-role resolution, safe initial workspace selection, explicit multi-workspace selection, and stale-account context guard.
- `src/lib/WorkspaceProvider.tsx`: authenticated membership lookup through `workspace_members`, then workspace metadata lookup; never uses `profiles.role` or `workspaces.owner_id` as workspace authorization.
- `src/main.tsx`: mounts the provider inside `AuthProvider` so the authenticated user is established before workspace lookup.
- `tests/workspace/workspace-context.test.mjs`: regression tests for role allow-listing, missing metadata, duplicate memberships, multi-workspace selection, and account-switch isolation; included in `npm test`.

The pure Node regression suite was run in an isolated local fixture: 4 tests passed. A full repository TypeScript/build run and GitHub Actions result are not yet available for this head; therefore this port is **not complete** and must not be treated as Preview-verified. The provider intentionally performs read-only lookups only; it does not create workspaces or modify membership rows. Workspace auto-provisioning and its trigger/RPC migration remain unported until the live Staging trigger/function contracts are fully reconciled.


## Workspace auto-provisioning: live Staging confirmation

A second read-only catalog pass inspected trigger definitions, function bodies, ACLs, and RLS policies:
- `auth.users` has an enabled `on_auth_user_created` trigger invoking `public.handle_new_user()`.
- `public.handle_new_user()` is SECURITY DEFINER with an empty search_path; it inserts the profile with platform role `user`, derives a bounded workspace name from signup metadata/email, and creates a free workspace only when the user has no owned workspace.
- `public.workspaces` has an enabled AFTER INSERT trigger invoking `private.ensure_workspace_owner_membership()`, which inserts the matching `workspace_owner` membership with conflict handling.
- `workspace_members_guard_last_owner` protects the last owner against removal/demotion.
- Current RLS policies use `private.*` membership/role helpers and permit self-membership reads; they do not rely on the alternate PR #47 public helper names.

Therefore Staging already has the essential signup → profile → free workspace → owner membership provisioning path. PR #17's numbered auto-provisioning migration must not be replayed onto this database. Future porting should test this existing trigger path and avoid creating a second trigger or replacing the live function without a precise forward-only compatibility reason.


## AI Agent selective port — Staging contract reconciliation

The PR #38 / PR #47 Agent implementation has now been selectively ported into this branch without importing their numbered foundation migrations:
- `src/pages/Agent.tsx` now uses the shared `WorkspaceProvider`, offers explicit selection when a user belongs to multiple workspaces, and clears task state immediately on account/workspace changes.
- `ai-agent/index.ts` and its validator retain bearer-token verification, workspace membership checks, strict `PROMORA_AI_GENERATION_ENABLED === "true"` kill switch, privacy acknowledgement, bounded request validation, structured Gemini output, durable task/content persistence, and refund handling.
- The AI Agent role allow-list was corrected to the live values `workspace_owner`, `workspace_admin`, and `workspace_member`. PR #38's literal `member` is not a valid Staging role.
- The PR #47 reference to `recover_stale_ai_generation_requests(uuid)` was removed: Staging exposes only `recover_stale_ai_generation_request(uuid, uuid)` with `TABLE(recovered boolean, outcome text)`. No unsupported RPC is called by the port.
- The PR #47 `feature_entitlements` helper was replaced with a local adapter reading the existing `user_entitlements.feature_overrides` and `workspace_entitlements.feature_overrides` JSONB columns. Lookup errors fail closed; an explicit user denial wins, otherwise workspace denial applies.
- Provider configuration checks now occur only after the caller's bearer token and workspace membership have been verified, avoiding disclosure of Gemini/service-role configuration to unauthorized callers.

The connected Staging catalog already contains the AI Agent persistence schema: `ai_tasks.actor_id`, `plan`, `error_code`, `updated_at`, and `completed_at`; actor-scoped insert/update policies; and the required `ai_generation_requests` fields. Its `content_items` table contains the fields used for generated draft insertion. Therefore no new Agent migration is included in this port.

No Gemini request was made and no Edge Function was deployed. The server-side kill switch remains a required exact-true gate; this branch does not change any secret or runtime gate value. The privacy acknowledgement is mandatory in both the UI and request validator. The UI copy describes Gemini Free Tier data handling; the user's Free Tier and billing status remains unverified, so live generation remains blocked pending that confirmation.

Regression coverage now includes request validation, privacy acknowledgement, role/gate contracts, workspace-scoped frontend behavior, entitlement precedence, and provider-config disclosure ordering. Full TypeScript/build, complete repository test suite, CI, and exact-commit Preview verification remain pending.


## Image / Video media contract audit

A read-only comparison of PR #39, PR #40, and PR #45 against live Staging found:
- `workspace-media` exists, is private, has a 52,428,800-byte (50 MiB) limit, and its allowed MIME list exactly matches PR #39's media-storage provisioning contract: JPEG, PNG, WebP, GIF, MP4, QuickTime, and PDF.
- Live `media_assets` has `id`, `workspace_id`, `kind`, `storage_key`, `prompt`, and `created_at`; live `media_asset_inspections` has the expected content type, expected size, validation status, detected type, actual size, validation timestamp, failure reason, and timestamps used by the Image/Video paths.
- PR #39 Image and PR #40 Video use the correct live workspace role names, `workspace-media`, and the live consume/refund RPC contracts. Their initial branch versions do **not** contain the required master + feature-specific exact-true generation gates. PR #47 later adds those gates, but its Image/Video functions also import the incompatible `feature_entitlements` helper and call the non-existent plural stale-recovery RPC.
- Their stale-request handling calls the existing singular `recover_stale_ai_generation_request(p_workspace_id, p_request_id)`, whose Staging return type is `TABLE(recovered boolean, outcome text)`; this differs from the unsupported plural bulk call in PR #47's Agent branch.
- PR #45's `ai-image-edit` Edge Function source currently has no explicit `PROMORA_AI_GENERATION_ENABLED` / Image-specific exact-true kill-switch check. Do not port or deploy it until both gates are enforced before any provider request, credit debit, or media mutation.

The PR #6-derived Image and Video Edge Functions have now been hardened in this branch with exact-true master + feature-specific gates, mandatory privacy acknowledgement in their request validators, Staging user/workspace entitlement checks, and provider-configuration checks deferred until after authentication and membership. The Studio UI now sends the required acknowledgement and uses the shared active Workspace context. Their regression tests have been extended but still require execution in a full repository checkout. PR #45 Image Edit remains unported because its source lacked explicit generation kill switches. This is not a deployment approval: provider free-tier eligibility, model billing, exact runtime secret gate values, full function tests, and Preview verification remain unverified. All media generation and editing remain disabled under the zero-cost policy until the user's billing confirmation is available.


## Content Studio / ai-generate compatibility hardening

The PR #41 Content Studio generation flow has been selectively ported into the existing PR #6 Studio page while preserving its separate Image/Video Studio implementation:
- Content Studio now uses the shared `WorkspaceProvider` and explicit workspace selection for multi-workspace users.
- The Gemini request includes `privacy_acknowledged: true` only after the user checks the data-use notice; the server validator requires the acknowledgement and rejects missing/false values.
- The existing `ai-generate` Edge Function now requires the exact-true `PROMORA_AI_GENERATION_ENABLED` server gate before accepting work.
- The function now checks only base Supabase URL/anon configuration before authenticating; service-role/Gemini provider configuration is checked only after the caller and workspace membership are verified.
- No provider request, credit debit, hosted function deployment, or secret change occurred.

The Content Studio still stores the post draft in the existing client-side Store state; persisting the resulting draft into the live `content_items` table remains a separate integration item. The live generation path remains disabled until the user confirms Gemini Free Tier/no paid billing and the operator explicitly enables the server-side gate.

## AI Image Edit and Content Studio persistence integration

The AI Image Edit endpoint has been hardened on this branch rather than copied unchanged from PR #45:
- Exact-true `PROMORA_AI_GENERATION_ENABLED` and `PROMORA_AI_IMAGE_GENERATION_ENABLED` server gates are mandatory.
- Request payloads are size-bounded and validate workspace, request, source media IDs, prompt length, supported aspect ratios, and explicit Gemini data-use acknowledgement.
- Caller authentication and workspace membership are checked before provider secret configuration is inspected.
- Feature access uses the existing Staging `user_entitlements` / `workspace_entitlements` contract for `ai_image`.
- The endpoint only edits a source image that belongs to the active workspace and has a `validated` media inspection; generated output is written to private `workspace-media`, inspected, and returned through a short-lived signed URL.
- Image Studio lists only validated image assets in the selected workspace, requests a signed preview only for the selected source, and passes the workspace, source media ID, prompt, ratio, and privacy acknowledgement to the edit endpoint. Newly generated and edited assets are added to the edit source list.

The live Staging `content_items` table was inspected read-only. Its columns support workspace-scoped title, caption, hashtags, platform, content type, draft/scheduled status, scheduled timestamp, publishing mode, and optional media asset reference. Its RLS policies allow workspace members other than client-role members to insert and update; select is membership/client-access scoped. Content Studio now loads saved items for the active workspace, inserts drafts/schedules into `content_items`, and persists the approval-to-scheduled transition with both item and workspace filters. Approval-required items remain database `draft` records until the user approves them; their publishing mode remains explicit.

No hosted migration, Edge Function deployment, provider call, secret read, or Production change was made. The new Image Edit and Content Studio regression tests are wired into `test:security`, but the full repository suite and browser/Preview verification have not yet been run. The isolated Image Edit payload validation check passed 6/6 cases in a temporary local fixture; this does not substitute for the committed integration tests or full CI.

## Session restoration and Remember me hardening

The auth/session work from PR #42 was selectively ported without changing Supabase project settings:
- Restored cached sessions are checked with Supabase Auth before protected routes unlock. Explicitly invalid/deleted credentials clear only this browser's local session; transient network/server failures preserve the cached session rather than forcing a false logout.
- The auth-event sequence guard still prevents a delayed `getSession()` snapshot from resurrecting a previous or signed-out account.
- The Supabase auth listener no longer restarts on React Router navigation; password login and immediate-session signup publish their returned session before navigating.
- Login and signup now expose Remember me. Supabase's single auth storage adapter selects localStorage or sessionStorage and migrates the existing token when the preference changes; passwords are never stored by this UI.
- Auth callback URLs use the current browser origin so Preview/Worker callbacks do not drift to a build-time hostname.
- Email-confirmation callbacks carry first-signup intent and route verified new users to the existing Welcome route; returning users continue to their sanitized destination.
- Authenticated public-home/logo navigation now directs users to Dashboard/workspace rather than the public landing page or login/signup controls.

The invalid-restored-user classifier passed 12/12 isolated local cases. The new committed auth tests are included in `test:auth`; they have not yet been run in a full repository checkout. Supabase project configuration, live sessions, SMTP, OAuth provider settings, and Preview browser behavior were not modified or tested in this pass.

## First-signup Welcome route

The current PR #6-derived branch referenced `src/pages/Welcome.tsx` from `App.tsx` but did not contain the page file. Added an authenticated Welcome screen to resolve that missing import and complete the first-signup route:
- Email confirmation callback carries `firstSignup=1`; Login waits for restored session before routing the new user to Welcome.
- Direct signup with an immediate session and Google signup route to Welcome.
- Welcome greets the authenticated user, offers an explicit Continue to Dashboard action, and respects reduced-motion preferences.
- Completion is stored as the `promora_welcome_completed` Supabase Auth user-metadata flag; no public-table schema change or migration was added.
- The Welcome route sanitizes its `next` destination before navigation.

This is the first welcome screen only. Birthday details, profile/company setup, avatar upload, and the multi-step onboarding sequence remain pending a separate schema and UX compatibility pass.

## Dropbox Vault / Import-Export audit (PR #46; read-only)

PR #46 was not ported wholesale. Its branch is based on a separate Arena branch, and its migration filename `008_dropbox_vault.sql` collides with PR #22's `008_notifications_rls_initplan_optimization.sql`. More importantly, its client/server action contract does not match the currently deployed Staging Edge Function.

Read-only Staging checks confirmed:
- The `supabase_vault` extension is already installed.
- Migration ledger already contains `dropbox_persistent_connection_vault` (version `20261211160331`); do not replay PR #46's duplicate `008_dropbox_vault.sql`.
- `dropbox-connection` is deployed as active version 3.
- Existing Vault RPCs are `SECURITY DEFINER`, use an empty search path, and enforce `service_role` or `auth.uid() = p_user_id`. The authenticated grant is therefore owner-scoped in the live Staging definitions.

Contract mismatch:
- PR #46 frontend/backend expects `exchange` with a server-side Dropbox app secret and redirect URI.
- The currently deployed Staging v3 endpoint accepts `save`, `status`, and `disconnect`, takes the public app key in the request, and performs the refresh-token save through the authenticated user's owner-scoped RPC.
- Porting PR #46 UI without updating/deploying its matching server endpoint would fail because the deployed function rejects `exchange`.
- The PR #46 server implementation is a stronger target for future integration because it keeps OAuth code exchange and refresh tokens on the server, but it requires verified server-side Dropbox app secret/redirect configuration. No secret values were read.

Additional review notes:
- PR #46's OAuth client uses PKCE, random state, a 10-minute pending-flow expiry, and current-account checks; account-switch regression tests are included.
- File Center content is stored in browser IndexedDB, partitioned by account ID but not encrypted or server-backed. The page explicitly notes that hosted Supabase file import/export is unavailable.
- Dropbox download currently trusts a declared `content-length` for the 100 MB limit and then calls `response.blob()`; it should enforce the limit against streamed/actual bytes as well. Dropbox upload helper has no independent size guard.
- Disconnect deletes the stored Vault refresh token but the reviewed handler does not call Dropbox's provider-side token revocation endpoint.

Decision: keep PR #46 out of PR #48 for now. Do not apply its migration or deploy its handler. A future integration should use a unique timestamped forward-only migration only if Staging schema proves it is required, align the client contract with the server endpoint, keep refresh tokens server-side, add actual-byte download/upload caps, and verify secret configuration without exposing secret values.

Image Edit source listing was adjusted after checking the live `deny_client_media_inspection_access` migration: the browser must not query `media_asset_inspections` directly. The branch now adds a `list_verified_images` action to `media-storage`; it runs only after bearer authentication and workspace membership checks, uses the service role to filter to `validated` inspections, and returns IDs only. The browser requests a short-lived signed URL only for the chosen asset. This updated Edge Function source is not deployed to Staging or Preview.

Further workspace isolation fixes:
- Authenticated Content Studio and Image Studio now write drafts to the active workspace's `content_items` row instead of the browser-global posts store; authenticated Content Studio reads only that workspace's persisted items.
- Authenticated Studio media lists no longer render browser-global media labels from another session.
- The `media-storage` CORS allowlist now includes the exact PROMORA Worker Preview hostname and only the known eight-hex Worker preview subdomain pattern, while preserving configured origin overrides.
