# PROMORA — Social Media Integration Status

> Updated: 7 December 2026. This report supersedes the earlier pre-backend assessment below; that assessment described an older source snapshot.

## Current verified implementation

| Capability | Current status | Evidence / boundary |
|---|---|---|
| Meta OAuth start | Implemented in backend | `supabase/functions/meta-oauth` validates the caller, requires Owner/Admin membership, creates expiring hashed state, and returns the Meta authorization URL. |
| OAuth callback and code exchange | Implemented in backend; live provider flow unverified | Callback atomically consumes state and exchanges the code. Facebook discovers Page candidates; Instagram Unified Login discovers assigned Instagram assets and encrypts the candidate set. Requires Meta app credentials and approved permissions. |
| Facebook Page / Instagram candidate selection | Implemented in backend; live provider flow unverified | Candidate list is actor/workspace scoped. Facebook uses Page assets; Instagram uses Unified Login assigned assets. Selection is one-time and atomically claimed; replay returns 409. |
| Token encryption and storage | Implemented in backend | Selected access token is encrypted before the service-role-only save RPC stores it in `social_token_vault`; authenticated clients cannot query the vault. |
| Disconnect | Local PROMORA disconnect implemented | Marks the account revoked, clears token reference, and deletes the local vault row. This does **not** call Meta's provider-side token revocation endpoint. |
| Workspace access control | Implemented in code and migration tests | Meta start/select/disconnect require Owner/Admin membership. Live provider and tenant tests still require staging credentials/fixtures. |

## Not yet implemented / not yet verified

| Capability | Status |
|---|---|
| Automatic Facebook / Instagram post publishing | Worker implemented in code; live provider publishing not verified. |
| Scheduled publishing worker / queue execution | Queue worker code exists; scheduled trigger and hosted execution are not verified for this rollout. |
| Media upload to Meta / durable object storage | Not implemented end-to-end. |
| Token refresh, expiry monitoring, provider-side revocation | Not implemented. |
| Meta webhook subscription and signature-verified event receiver | Not implemented. |
| Real Insights API ingestion | Not implemented; analytics remain labelled demo data. |
| Live Facebook Page / Instagram Professional connection | Not tested; requires Meta App ID/Secret, callback configuration, encryption key, and an approved test account/Page. |
| Google, TikTok, YouTube, LinkedIn, Pinterest integrations | Not implemented. |

## Security and rollout notes

- Keep `META_APP_SECRET`, `META_TOKEN_ENCRYPTION_KEY`, and Supabase service credentials only in Supabase Edge Function secrets. Never place them in browser variables, source files, or chat.
- Apply the Meta OAuth session migrations before deploying the matching Edge Function version.
- The current staging deployment has `meta-oauth` v8 active. Migration `20261207180000_meta_oauth_selection_once.sql` is applied and the one-time selection claim column exists.
- Static CI verifies the replay guards, encryption-related code paths, and authorization assertions. This does not substitute for a real Meta OAuth connection test.
- A successful OAuth account connection does not mean publishing, scheduling, analytics, webhooks, or refresh are available.

## Current verdict

**Meta OAuth backend: implemented, live provider connection pending.**  
**Publishing / scheduling / media upload / analytics ingestion / webhooks: not yet implemented end-to-end.**

Do not represent a connected account or a published post as real until the corresponding provider-backed operation has passed a live staging test.


## 8 December 2026 — AI Studio follow-up

- Content Studio caption/hashtag generation now uses the authenticated Gemini endpoint and correct section parsing.
- Video Studio idea concepts and four-scene scripts now use Gemini AI; final MP4 rendering is still not available.
- Image Studio now invokes the JWT-protected `ai-image-generate` Edge Function and can display/download its generated image response.
- The image function is deployed to Supabase staging as version 1. It uses `GEMINI_API_KEY`, checks workspace membership, consumes 20 credits, validates returned image signatures and refunds provider failures.
- Image output is temporary in the browser session. Persistent private media storage remains pending; the bucket and validation ledger are not deployed.
- The Preview deployment flag and server-side Gemini secret availability have not been confirmed, so successful live provider generation is not claimed.


### 8 December 2026 — AI generation backend rollout

- Gemini AI text generation is wired into Content Studio and Video Studio idea/script creation.
- The Gemini image endpoint is deployed to staging (v1); the Gemini Omni video endpoint is deployed to staging (v2). Both require a valid user JWT, workspace membership, AI credits and a configured server-side `GEMINI_API_KEY`.
- Preview-only `VITE_ENABLE_AI_GENERATION=true` has been configured. Demo data remains disabled. Production settings are unchanged.
- Meta OAuth start/callback/account selection/disconnect remain implemented in the staging backend, but live account connection still requires configured Meta secrets and approved app permissions.
- Neither generated image/video is persisted to the workspace media library yet. Storage bucket/migration rollout and real media upload validation remain pending.
- No automatic Facebook/Instagram publishing, token refresh, provider webhook, or real Insights ingestion is claimed.


## 15 December 2026 — Instagram Unified Login implementation (feature branch)

- Added an Instagram-only Unified Login authorization path using the server-side `META_INSTAGRAM_LOGIN_CONFIG_ID` setting and the supplied Meta Configuration ID.
- Instagram authorization sends `config_id`, `response_type=code` and `override_default_response_type=true`; it does not send a legacy `scope` list. The Facebook Page connection path retains its existing scope-based flow.
- Instagram callback exchanges the authorization code once, then discovers only assets returned by `/me/assigned_instagram_accounts`.
- The encrypted candidate record stores the Business Integration System User token for the selected Instagram asset. The publishing worker continues to decrypt the selected account token server-side from `social_token_vault`; it does not require a Page access token for this path.
- Added unit/security coverage for numeric configuration IDs, assigned-account parsing, no Page-token assumption, and OAuth routing.
- No comments, messages, insights, ads, or analytics permissions are requested by this implementation. The exact permissions remain controlled by the Meta Configuration selected in the Meta dashboard.
- This is a feature-branch implementation only. It has not been deployed to Supabase or Preview and has not passed a live Meta OAuth/publishing test. Do not claim an account is connected or a post published until those tests pass.

### Required server-side configuration

- `META_APP_ID`: confirmed App ID.
- `META_INSTAGRAM_LOGIN_CONFIG_ID`: confirmed Unified Login Configuration ID.
- The Instagram Unified Login configuration should grant only `instagram_basic` and `instagram_content_publish` for this organic publishing scope; do not add ads, comments, messages, or insights permissions.
- `META_APP_SECRET`, `META_TOKEN_ENCRYPTION_KEY`, Supabase credentials, Graph API version and callback/return URLs remain server-side Supabase Edge Function secrets.
- Never expose App Secret, system-user access tokens, or encrypted token material to the browser or chat.


### 15 December 2026 — CI verification update

- GitHub Actions run #349 for the current feature-branch head completed successfully: TypeScript check, production build, and the full configured security/authentication test suite passed.
- Instagram Unified Login security tests passed: 17/17, including configuration ID validation, assigned-asset parsing, OAuth parameter routing, candidate-token redaction, and configuration validation before session creation.
- Hosted Supabase integration tests were explicitly skipped because isolated staging test secrets/fixtures were not configured. This is not a live Supabase verification.
- No Supabase Edge Function deployment, Preview deployment confirmation, Meta OAuth connection, or real Instagram test post is claimed by this CI result.

- Staging deployment completed: Supabase project `postora-ai-rls-test` now serves `meta-oauth` Edge Function v12 with the Unified Login handler and `meta-security.mjs`. Project health is `ACTIVE_HEALTHY`; the existing one-time selection migration is present. The function has not yet been exercised with a real authenticated Meta account. Secret values are not readable through the connected management tools, so their presence and correctness remain unverified.


### 15 December 2026 — Publishing / media / scheduler deep audit

This is a source-level audit of the stacked PR #6 → PR #49 implementation. It is not a hosted integration or provider test.

#### What is present in PR #6 source

- The private media lifecycle is implemented in code: `media-storage` creates a workspace-scoped media row and inspection record, issues a short-lived signed upload URL, then downloads the uploaded object server-side and checks the actual file size and detected content signature before marking it validated.
- The storage bucket is private and the worker reads only media assets from the same workspace. The worker creates a 300-second signed URL from the validated private object and asks Meta to fetch that URL for Instagram images/Reels or Facebook media. This is URL-based provider ingestion, not a direct byte-stream upload to Meta.
- Instagram image publishing creates a media container and publishes it. Reels additionally polls container status before calling `media_publish`.
- The worker reads the encrypted account token from `social_token_vault` and decrypts it server-side. It does not send token material to the browser.
- The queue has an atomic `SKIP LOCKED` claim RPC, lease token/expiry columns, and lease-guarded completion/failure RPCs in the PR #6 migration set.

#### Blocking gaps found in source

1. **Scheduler source is not included in PR #6's changed-file list.** The PR description and historical Staging audit refer to a one-minute Cron job that exists but is inactive. The exact applied Cron/Vault migration source was not recovered in the earlier migration-lineage audit. Therefore this PR cannot yet be treated as a reproducible scheduler installation. Verify the actual Staging `cron.job` row, command/URL, secret reference and active flag read-only; recover the exact migration source before proposing any DDL. Do not activate it.
2. **Lease/batch safety — source correction prepared on PR #49 branch.** The worker now claims one job per invocation and requests the maximum 600-second lease, avoiding the prior five-job sequential wait. This deliberately trades throughput for safety until a heartbeat/concurrency design is tested. Regression coverage asserts the single-job limit and lease duration. The migration is not applied and the worker/Cron are not deployed or activated.
3. **Ambiguous publish outcomes need reconciliation.** The worker maps timeouts/5xx to `provider_timeout_ambiguous` and the SQL failure RPC makes that terminal rather than automatically retrying, which avoids blind duplicate posts. However, there is no provider-side reconciliation path in this implementation. Add a distinct reconciliation state/flow before treating ambiguous failures as recoverable.
4. **Token expiry has no refresh path.** Meta error code 190 becomes `token_expired`; it is not refreshed or automatically retried. Token refresh, expiry metadata/monitoring and reauthorization UX remain release blockers.
5. **Media compatibility is not fully certified.** The upload service accepts up to 50 MiB and validates file signatures, but source-level checks do not prove Instagram's current per-format dimensions, duration, codec, aspect-ratio or account-specific limits. The worker's Reels path requires MP4, and image/Reels provider fetch depends on a 5-minute signed URL remaining fetchable by Meta. Run provider contract and real test-account tests for each supported media format.
6. **The worker has no live-provider evidence.** Static security tests and CI do not prove that the selected Unified Login system-user token has the required publishing permission, that Meta can fetch the private-storage signed URL, or that container processing and publication succeed.

#### Required next gates

- Recover and compare the exact Staging Cron/Vault migration provenance; inspect scheduler state read-only and keep it inactive.
- Validate the single-job/600-second lease correction with CI and isolated concurrency/expiry tests; keep throughput capped until those tests justify heartbeat-based parallelism.
- Add a provider reconciliation design for ambiguous results and a token-expiry/reauthorization path.
- Verify the media-to-Meta URL fetch and all supported media constraints against a dedicated test Instagram Professional account.
- Run an explicitly approved end-to-end test: upload → server validation → schedule/claim → Meta container → publish → provider post ID/permalink persisted. Until then, media upload, scheduling and publishing remain implemented in code but not verified end-to-end.

No code was deployed, no migration was applied, no Cron was activated, no secrets were read or changed, and no live post was created by this audit.


## 15 December 2026 — read-only Staging scheduler reconciliation

The connected Staging project `postora-ai-rls-test` (`nppeoxaamraysxxrgiak`) was inspected using read-only catalog queries. No DDL, secrets, function deployment, or scheduler state was changed.

- Installed extensions: `pg_cron 1.6.4`, `pg_net 0.20.4`, `supabase_vault 0.3.2`.
- The `cron.job` catalog contains `promora-publishing-worker`, scheduled `* * * * *` (every minute), with `active = false`.
- Boolean inspection confirms the command targets `/functions/v1/publishing-worker`, uses `net.http_post`, reads from `vault.decrypted_secrets`, references the expected `publishing_worker_secret` name, and sends the worker's expected `x-publishing-worker-secret` header. The command text and all secret values were deliberately not retrieved.
- Vault secret-name presence is confirmed for `publishing_worker_secret`; its value was not read.
- `cron.job_run_details` has zero recorded executions for this job, consistent with the inactive flag.
- Applied Staging migration history includes `publishing_scheduler_extensions` (version `20261207191859`) and `publishing_worker_vault_and_inactive_cron` (version `20261207191919`). Their exact SQL source files are still absent from the PR #6 base branch and PR #49 head tree; migration provenance therefore remains unresolved. PR #15's prior lineage report independently records the same two missing sources.
- Do not activate the job or recreate/replay either migration until the exact source and current deployed worker version are reconciled.

### Worker lease correction CI — run #49384356651

- The single-job claim / 600-second lease source correction passed TypeScript check, production build, and the configured security/authentication regression suite.
- The GitHub Actions workflow concluded SUCCESS.
- Hosted Supabase Auth/RLS/Storage integration did **not** run: `SUPABASE_INTEGRATION_TESTS=false` and the required isolated staging test variables were absent. Those steps reported SKIP, not a live pass.
- This CI run does not verify a deployed worker, Cron invocation, Meta media fetch, OAuth, or real publishing.

This remains a source and read-only staging audit only. No Cron activation, migration application, Edge Function deployment, real post, Production change, merge, or payment/secret change occurred.


## 15 December 2026 — deployed Staging media/worker state (read-only)

- Staging `media-storage` Edge Function is ACTIVE at version 5 with `verify_jwt = true`. Its deployed `index.ts` is not byte-for-byte identical to the PR #6 base-branch source; deployment/source drift must be reconciled before any replacement deployment.
- The `workspace-media` Storage bucket exists and is private (`public = false)); its configured limit is 52,428,800 bytes (50 MiB), with JPEG/PNG/WebP/GIF, MP4/QuickTime and PDF MIME allowlist.
- Staging currently has 0 `media_assets`, 0 `media_asset_inspections`, 0 `publishing_jobs`, and 0 scheduled content items. Therefore the durable upload/validation path has no hosted fixture or successful object-level evidence in this project.
- Staging `publishing-worker` is ACTIVE at version 5 with `verify_jwt = false`. Its deployed source still has `MAX_JOBS = 5` and `LEASE_SECONDS = 180`; the PR #49 single-job/600-second correction is source-only and has not been deployed.
- The one-minute `promora-publishing-worker` Cron remains inactive and has 0 recorded runs. The private bucket configuration and active function versions do not constitute an end-to-end media upload or publishing test.

No files were uploaded, no rows were inserted, no function was deployed, and no scheduler or secret was changed during this inspection.


## 15 December 2026 — Cloudflare build and media source drift follow-up

Read-only Cloudflare build-log inspection identified two independent build configuration failures for commit `3eaf00f37ce617519e4cb85a71d7980ac5ee5a1e`:

- A Workers build using `npx wrangler preview` failed because the Wrangler configuration used by that build has no `previews` block. The log explicitly recommends adding an empty `previews: {}` block. The application dependency install and Vite production build completed before this deploy-command failure.
- A separate Worker build failed because its configured Build API token belongs to a user who has left the Cloudflare organization. Cloudflare says the token is invalid and must be replaced by an organization member with access to that Worker.

These are deployment configuration/ownership failures, not evidence of a TypeScript or Vite application build failure. No Wrangler configuration or Cloudflare token was changed in this audit. The repository root on the PR #49 branch has no `wrangler.toml`, `wrangler.json`, or `wrangler.jsonc` file, so the exact dashboard/build configuration source for the missing preview block still needs to be located before changing it.

### Staging media-storage source comparison

The active Staging `media-storage` v5 source was compared with PR #49's checked-in `supabase/functions/media-storage/index.ts`:

- Both implement authenticated workspace membership checks, private `workspace-media` bucket verification, signed upload URL creation, server-side size/signature inspection, and short-lived signed downloads.
- The deployed Staging version includes an origin helper that additionally accepts the configured Preview Worker hostname and matching `*.promora-preview.pages.dev` hostnames. The checked-in PR #49 source uses only the configured allowlist (defaulting to the Pages preview hostname and localhost).
- Staging function configuration is `verify_jwt = true`; this matches the expected user-authenticated media API boundary.

This is a concrete source/config drift, not a confirmed vulnerability. Reconcile the intended CORS origin policy and preserve the current deployed behavior deliberately before any future deployment. Do not blindly replace the deployed function with the narrower source allowlist.

The Staging publishing worker remains v5 with the older five-job/180-second lease constants; the one-job/600-second correction is still source-only. The scheduler remains inactive with no recorded Cron runs. No function deployment, Cloudflare setting/token change, migration, Cron activation, secret access/change, or live publish occurred.


## 15 December 2026 — token-expiry and ambiguous-outcome source review

A focused review of the OAuth save RPC, publishing worker and job transition migrations confirms:

- Meta OAuth currently saves `social_accounts.token_expires_at = NULL` for both platform connection paths. The OAuth callback does not persist an `expires_in` value or a derived expiry timestamp.
- The worker detects Meta error code 190 as `token_expired`. It does not refresh the token or automatically retry; the job becomes terminally failed and requires a reconnect/recovery path.
- The worker maps request timeouts, Meta 5xx outcomes and a failed post-success completion RPC to `provider_timeout_ambiguous`. The SQL transition keeps that outcome terminal rather than re-queuing it, preventing blind duplicate publication.
- Provider post ID, permalink and publication timestamp are persisted through the lease-guarded completion RPC, with a unique index on (social account, provider post ID). However, there is no job-level provider reconciliation process to determine whether a timed-out publish actually succeeded.

Added `tests/security/publishing-token-expiry-security.test.mjs` to lock down the current safety boundary: token expiry remains fail-closed/non-retryable, and the test explicitly records that expiry metadata and refresh are not yet implemented. This is a regression guard and gap declaration, not a token-refresh implementation.

### Remaining implementation gates

1. Persist provider expiry metadata only after confirming the exact expiry semantics for both Facebook Login and Instagram Unified Login responses; do not infer token lifetime.
2. Add a secure refresh/reconnect workflow with server-side encrypted token replacement and account state/UX that does not leave expired accounts looking healthy.
3. Add a durable ambiguous-publish reconciliation state and operator/user recovery flow. Do not retry a publish request whose provider outcome is unknown.
4. Validate both paths against a dedicated test Page and Instagram Professional account before any real publishing.

No OAuth exchange was performed, no token or secret was read, no migration was applied, and no provider publish was attempted during this review.

## 15 December 2026 — token-expiry reauthorization UX correction

- When the publishing worker receives Meta's explicit OAuth error code 190, it now marks the affected workspace-scoped social_accounts row as `expired` before terminally failing that publishing job. The account's encrypted token remains server-side; it is not automatically refreshed or retried.
- The Accounts page now distinguishes expired connections, keeps them visible, explains that publishing is paused, and offers a Reconnect action that starts the existing Meta OAuth flow. Successful account selection updates the existing account row back to `connected` through the existing atomic save function.
- The status values `expired` and `revoked` are already allowed by the initial schema. This change requires no new migration.
- Added regression assertions for the worker's workspace-scoped expiry update and the Accounts page's reconnect path.
- This is a feature-branch source change only. The worker is not deployed to Staging, no token was refreshed, and no live OAuth or publishing test was performed.


### Media CORS deployment-parity reconciliation

- Read-only comparison of Staging `media-storage` v5 with the PR #6 source found that deployed Staging explicitly allows the Preview Worker hostname and HTTPS `*.promora-preview.pages.dev` origins in addition to configured exact origins.
- The feature-branch source now mirrors that narrow rule: exact configured origins, one exact Worker hostname, and HTTPS-only single-label Pages preview subdomains. It validates parsed origin equality and does not use a global wildcard.
- Added a regression assertion for the allowlist shape. This is a source-only reconciliation; no Edge Function deployment or CORS runtime test was performed.
