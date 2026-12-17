# PROMORA Media Infrastructure — Implementation & Staging Guide

Real server-side AI media pipeline. **No provider keys exist in frontend
code.** Every generation path runs in a Supabase Edge Function, charges
credits server-side before work starts, validates provider output by
magic bytes (never by extension/claims), stores results in private
Supabase Storage, and fails closed with a clear configuration error when
a provider is not configured. Nothing is faked: an unconfigured provider
returns `503 provider_not_configured`, never demo output.

## Current AI backend contract — 13 December 2026

The current Agent, Image Studio and Video Studio integration uses the existing
001–007 workspace foundation. The additive migration
`20261213190000_ai_backend_foundation_compatibility.sql` extends that schema;
it does not replace the legacy `generation_jobs` table, the `media` bucket,
or the `feature_entitlements` table.

- **One credit ledger:** `ai_credit_transactions` remains the only source of
  truth. `consume_workspace_ai_credits` wraps the existing atomic
  `spend_credits` path and returns the debit transaction id. Refunds use
  `reverses_transaction_id` plus a unique index so a debit can be refunded
  only once.
- **Request tracking:** `ai_generation_requests` provides workspace-scoped
  request idempotency, actor ownership, result metadata and stale-request
  recovery. It is service-role only.
- **Entitlements:** all three AI endpoints consult the existing
  `feature_entitlements` table. No parallel `user_entitlements` or
  `workspace_entitlements` tables are introduced. This foundation has no
  verified plan-to-feature matrix: generation is allowed only when an explicit
  row exists with `enabled=true`. Missing rows, disabled rows and lookup errors
  fail closed; plan defaults are not inferred.
- **Media:** existing `media_assets` is reused. Server-only
  `media_asset_inspections` records signature/size validation. The old private
  `media` bucket is untouched; a separate private `workspace-media` bucket
  is provisioned and verified through the Supabase Storage API, never by
  inserting directly into Storage system tables. Browser uploads/downloads
  use short-lived signed URLs issued after workspace membership checks.
- **AI Agent:** `ai_tasks` is extended with `actor_id`, JSON `plan`,
  `error_code`, `updated_at` and `completed_at`. Legacy task rows remain
  readable; new task writes are actor-scoped and client-role writes are denied.
- **Provider:** current Agent/Image/Video Edge Functions use the server-only
  `GEMINI_API_KEY` and optional model variables. Text Agent uses the shared
  `PROMORA_AI_GENERATION_ENABLED` / `VITE_ENABLE_AI_GENERATION` gates. Image
  and Video additionally require independent server and frontend flags, all
  default false. Google's current pricing lists Gemini 3.1 Flash Image and
  Gemini Omni video generation as unavailable on the free tier; keep those
  feature flags false under PROMORA's $0-only policy. Only the text Agent
  model may be considered for a free-tier path after quota limits are verified.
- **Video quality:** native generation accepts 720p and 1080p. 240p/480p are
  rejected before request claim or credit debit until a real transcoding stage
  is available; the service must not mislabel a 720p result as lower quality.

The old `ai-video-generate`/ `ai-image-edit` provider contracts described in
the historical Batch sections below are not the active Studio request
contract. They are retained as historical/legacy documentation until their
remaining callers are removed.

## Current architecture

```
Browser (Agent / Image Studio / Video Studio)
  └─ supabase.functions.invoke ──► Edge Functions (JWT + workspace checks)
        ├─ ai-agent ──────────────► Gemini Interactions API (server key)
        ├─ ai-image-generate ─────► Gemini image generation/editing (paid-only; gated off)
        ├─ ai-video-generate ─────► Gemini video generation (paid-only; gated off)
        └─ media-storage ────────► private workspace-media bucket
  ◄─ short-lived signed URLs; shared credit ledger + request recovery
```

Legacy STT, standalone image-edit, and FFmpeg render flows below remain
separate historical capabilities and are not evidence that the current
Agent/Image/Video provider path is enabled or deployed.

Shared pieces:

- `supabase/functions/_shared/core.mjs` — JWT auth, RLS-backed workspace
  membership assert, credit spend/refund, generation-job ledger, private
  storage asset store/download.
- `supabase/functions/_shared/validate.mjs` — pure validators (magic-byte
  sniffing, aspect/duration/resolution rules, provider response parsers,
  SSRF guard on provider result URLs). Node-unit-tested.
- `supabase/functions/_shared/subtitles.mjs` — STT segment normalization,
  SRT/VTT builders (mirrors `src/lib/media.ts` timestamp semantics).
- `generation_jobs` (migration 004) — one row per client request:
  `unique(workspace_id, client_request_id)` makes every retry/resume
  resolve to the same job. Members can SELECT their workspace's jobs;
  writes are service-role only.

## Legacy Batch 1 — Earlier AI video generation contract (`ai-video-generate`)

- Body: `{workspace_id, client_request_id, prompt, duration_sec: 10|15,
  aspect_ratio, resolution}`. 60/75/90s projects generate sequential
  15s clips (existing editor flow, `clip.idempotencyKey` per clip).
- Credits: `spend_credits` **before** generation (env
  `VIDEO_CLIP_CREDITS`, default 25), idempotency key = client_request_id.
  Any failure after charging refunds exactly once
  (`refund_credits`, key `…:refund`, guarded by `credits_refunded`).
  Successfully generated clips are stored immediately, so a later clip
  failure never loses earlier clips; re-invoking a succeeded request
  returns the stored asset.
- Provider contract (server env): `POST {VIDEO_PROVIDER_BASE_URL}/videos/generations`
  `{model, prompt, duration, aspect_ratio, resolution, idempotency_key}`
  → sync `{url}` or async `{id, status}`; poll
  `GET /videos/generations/{id}` (bounded; re-invocation resumes the same
  provider job via `provider_job_id`).
- Resolutions are gated by `VIDEO_PROVIDER_RESOLUTIONS` (default
  `480p,720p,1080p`) — unsupported requests are rejected, never silently
  downgraded. Output is downloaded server-side, sniffed (MP4 `ftyp` /
  WebM EBML), size-checked (≤200MB), then stored as
  `media/<workspace>/video/<uuid>.<ext>` with a `media_assets` row.
  Success is reported only after a real stored file exists.

## Batch 2 — Server-side speech-to-text (`ai-stt-transcribe`)

- Multipart upload `{audio, workspace_id, client_request_id}`; size
  ≤50MB and container sniffed (MP3/WAV/OGG/MP4/WebM) before any provider
  call.
- Calls Whisper-compatible `POST {STT_PROVIDER_BASE_URL}/audio/transcriptions`
  (`response_format=verbose_json`, `timestamp_granularities[]=segment`)
  with server-held credentials; segments are normalized to sentence cues
  with real timestamps; SRT + VTT are generated server-side and returned.
- Editor keeps full caption correction/timing editing and SRT/VTT export
  (existing UI). Optional `STT_CREDITS_PER_MINUTE` (default 0 = free).
- Unconfigured → `503 provider_not_configured`; **no captions are ever
  invented** (browser SpeechRecognition and manual cues remain the
  explicitly-labelled alternatives).

## Legacy Batch 3 — Earlier standalone image editing contract (`ai-image-edit`)

- Source is an existing workspace asset (`source_asset_id`, DB-validated
  against workspace + `media_assets` row) or a base64 PNG/JPEG upload
  that is first stored as a new source asset. `image_url`/`source_url`
  fields are rejected outright — arbitrary external URLs are never fetched.
- All 10 production aspect ratios supported (1:1 … 21:9), mapped to
  1024px-long-edge sizes. Credits charged before the provider call
  (`IMAGE_EDIT_CREDITS`, default 10), refunded once on failure.
- Provider: `POST {IMAGE_PROVIDER_BASE_URL}/images/edits` multipart
  (`image`, `prompt`, `size`, `model`) → `b64_json` or `url` (SSRF-guarded
  download). Output magic-sniffed (PNG/JPEG, ≤25MB); the result is a
  **new** asset linked via `media_assets.source_asset_id`; the original
  is never modified or returned as the edit.

## Batch 4 — FFmpeg rendering (`ai-render` + `server/render-service`)

- `server/render-service` is a standalone Node service (Dockerfile
  included) using a real FFmpeg binary (`FFMPEG_PATH` → `ffmpeg-static`
  → PATH). Endpoints: `POST /render`, `GET /jobs/:id`,
  `GET /jobs/:id/file`, `DELETE /jobs/:id` (cancel), shared-secret auth.
- Pipeline: per-clip trim → fps/scale/crop to exact 720p/1080p →
  `eq` brightness/contrast/saturation → xfade transitions
  (fade/slide/zoom→fade) + acrossfade → drawtext overlay + burned
  captions (per-cue `enable='between(...)'`; skipped with an explicit
  `text_overlay_skipped_no_font` warning only when no font exists in the
  deployment image) → original-audio volume / background-music `amix` /
  mute. Silent stereo is synthesized for clips without audio so A/V sync
  holds.
- Encoders: MP4 = libx264 + AAC (`+faststart`); WebM = VP9 + Opus.
  Output is ffprobe-validated (container, codec, height, duration)
  inside the service and again in `ai-render` (sniffed container must
  equal requested format — **WebM is never renamed to MP4**). Invalid or
  incomplete renders fail the job; progress is reported per job;
  cancellation kills the FFmpeg child. Completed files are stored in
  private workspace storage with probe metadata on the asset row.
- `ai-render` downloads clip bytes from workspace storage (asset ids or
  workspace-prefixed storage keys only), submits to the renderer,
  polls resumably (same `client_request_id`), validates, stores.
  Optional `RENDER_CREDITS` (default 0).

## Batch 5 — Hosted Supabase: what is verified where

Historical verification note: the earlier 34/34 PGlite result applied only to the then-current 001–004 test set. It is not a verification result for the new AI compatibility migration. The updated disposable PGlite suite now includes migrations 001–007 plus the compatibility migration and must pass in CI before any Preview deployment.

- Migrations 001–004 apply cleanly; RLS on every workspace-scoped table
  including `generation_jobs`; cross-workspace reads denied both
  directions; member writes to jobs denied (service-role only).
- Credit spend/refund idempotency (replays apply once), member
  self-refund denial, ledger immutability, concurrent-spend safety via
  the atomic `apply_credit_transaction` ledger (unique idempotency keys).
- Job idempotency (`unique(workspace_id, client_request_id)`), media
  provenance chain (`provider`, `source_asset_id`, `meta`).

Verified **locally with real binaries** (`npm run test:render`, 5/5;
`npm run test:functions`, 10/10): FFmpeg MP4/WebM output probe-validated,
container sniffing, provider-response parsing, SRT/VTT generation.

**Requires a staging Supabase project (not yet available — SKIPPED, not
faked):** applying migrations 001–004 to a hosted project, Storage
bucket/policy enforcement on the real `storage` schema (policies are
defined in 003 and skipped on PGlite, which has no `storage` schema),
Edge Function JWT/service-role behaviour, live provider calls, and
end-to-end authenticated upload/download. Do not claim these pass until
run against staging with real test accounts.

### Live test project audit (13 Dec 2026)

The connected Supabase project `postora-ai-rls-test` is identified as the
non-production test project in the Postora-ai organization, region
`ap-south-1`, status `ACTIVE_HEALTHY`. It is **not empty**: the read-only
inventory found 4 workspaces, 4 workspace memberships, 2 AI generation
requests and 1 credit-ledger row. No user rows or secrets were changed.

The live schema is a different lineage from this PR's 001–007 foundation.
The following mismatches were verified read-only:

- `feature_entitlements` and `generation_jobs` do not exist.
- `ai_credit_transactions` has `subject_user_id`, `request_id` and
  `usage_amount`, but does not have the `kind` and `idempotency_key`
  columns assumed by this PR's ledger wrapper.
- The live project exposes `private.consume_workspace_ai_credits`; the
  migration's replacement calls `public.spend_credits`, which is absent.
- The live `recover_stale_ai_generation_request(uuid, uuid)` returns
  `TABLE(recovered boolean, outcome text)`, while this migration attempts to
  replace it with `void`. PostgreSQL cannot change a function return type
  with `CREATE OR REPLACE`.
- The only Storage bucket found is private `workspace-media`; there is no
  legacy `media` bucket to preserve.

**Do not apply `20261213190000_ai_backend_foundation_compatibility.sql` to
this project.** It is not compatible with this live schema as written. A
separate staging-specific migration/adapter must be designed and tested before
any database change.

### Read-only Staging schema revalidation (17 Dec 2026)

The connected project `postora-ai-rls-test` was re-inspected through the
Supabase database metadata and read-only SQL interfaces. This is a fresh
inventory only; no schema, data, Storage bucket, function, secret, or migration
was changed.

Confirmed current contracts:

- `public.feature_entitlements` and `public.generation_jobs` are still
  absent. The project instead has `public.workspace_entitlements` and
  `public.user_entitlements`; neither is a drop-in replacement for the
  explicit per-workspace feature allow-list expected by this PR.
- `public.ai_credit_transactions` columns are
  `id, workspace_id, delta, reason, balance_after, created_at, request_id,
  reverses_transaction_id, usage_amount, subject_user_id`. It does not have
  `kind` or `idempotency_key`. The PR migration's
  `apply_credit_transaction` and stale-debit lookup therefore cannot run
  against this table contract as written.
- `public.ai_generation_requests` already exists with the request/actor/status
  fields used by the deployed backend, but its `prompt_hash` constraint
  requires exactly 64 lowercase hexadecimal characters. Keep that existing
  constraint and unique request contract in any adapter design.
- `public.media_assets` exists with `id, workspace_id, kind, storage_key,
  prompt, created_at`. `public.media_asset_inspections` exists and includes
  an additional `updated_at` column. The only Storage bucket is private
  `workspace-media`; there is no legacy `media` bucket.
- Existing RPC signatures include
  `public.consume_workspace_ai_credits(uuid, integer, uuid, text)`,
  `private.consume_workspace_ai_credits(uuid, integer, uuid, text)`,
  `public.refund_workspace_ai_credits(uuid, text)`, and
  `public.recover_stale_ai_generation_request(uuid, uuid)`.
  The stale recovery function returns
  `TABLE(recovered boolean, outcome text)`, not `void`. The read-only
  function inventory did not find `public.spend_credits`,
  `public.credit_balance_of`, or `public.apply_credit_transaction`.
- The recorded Supabase migration history does not contain
  `20261213190000_ai_backend_foundation_compatibility`; this PR migration
  has not been applied to the connected project.

**Updated decision:** the incompatibility is not limited to one return type.
The current PR migration assumes a different credit ledger, entitlement
model, and RPC lineage. Do not attempt to make it fit by adding just the
missing columns or dropping/recreating the existing recovery function.
Design a separate staging adapter against the live contracts, preserve the
current credit ledger and idempotency guarantees, and validate it on a
disposable database snapshot before requesting any hosted migration.

### Live test Edge Function safety gates

The following fail-closed gates were deployed to the identified test project;
all function versions were re-read after deployment to verify the source:

- `ai-agent` v14: master `PROMORA_AI_GENERATION_ENABLED` exact-true gate
  and server-side `privacy_acknowledged === true` validation.
- `ai-image-generate` v8: master plus
  `PROMORA_AI_IMAGE_GENERATION_ENABLED` exact-true gates.
- `ai-video-generate` v11: master plus
  `PROMORA_AI_VIDEO_GENERATION_ENABLED` exact-true gates.
- Legacy `ai-generate` v12 and `ai-image-edit` v3: separate legacy-only
  exact-true flags, so enabling the new Agent/Image switches cannot reopen
  the old endpoints.

No AI provider request was made and no generation flag was set by this work.
The connector does not expose current Supabase secret values, so the runtime
values of existing flags could not be independently confirmed. The deployed
source requires each relevant flag to equal the exact string `true`; `.env.example`
defaults all feature and legacy flags to false. No database migration, bucket
mutation, Production deployment, or payment configuration change was made.
The active function code remains manually authenticated where
`verify_jwt=false`; do not change that setting without preserving the
in-function JWT validation.

### Edge Function runtime revalidation (17 Dec 2026)

A fresh read-only Edge Function inventory confirmed these active versions on
`postora-ai-rls-test`:

| Function | Active version | `verify_jwt` | Source gate verified |
|---|---:|---:|---|
| `ai-agent` | 14 | false | `PROMORA_AI_GENERATION_ENABLED === "true"` and server-side `privacy_acknowledged === true` |
| `ai-image-generate` | 8 | false | Master AI gate plus `PROMORA_AI_IMAGE_GENERATION_ENABLED === "true"` |
| `ai-video-generate` | 11 | false | Master AI gate plus `PROMORA_AI_VIDEO_GENERATION_ENABLED === "true"` |
| `ai-generate` (legacy) | 12 | true | `PROMORA_LEGACY_AI_GENERATE_ENABLED === "true"` |
| `ai-image-edit` (legacy) | 3 | false | `PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED === "true"` |

For the three current functions with `verify_jwt=false`, the deployed source
contains in-function bearer-token validation; do not enable a provider or
change JWT verification settings without preserving that validation. The
legacy endpoints use independent legacy-only flags. Function source and
version metadata were inspected; secret values are not exposed by this
inventory, so the actual runtime values of any kill switches remain
unverified. No invocation, deployment, or secret change was performed.

### Remaining staging validation

1. Design a compatibility migration for the actual test schema; do not reuse
   the current foundation migration until its ledger and function contracts
   are reconciled.
2. Verify the resulting RLS policies, credit debit/refund idempotency and
   stale-request recovery against a disposable test workspace.
3. Verify signed upload/download and media validation using non-sensitive
   test files.
4. Keep all AI generation flags false until the specific AI Studio project is
   confirmed to remain on the $0 Free Tier with no billing upgrade.
5. Do not run image/video provider smoke tests under the $0-only policy.
6. The Agent UI and Edge Function both require explicit disclosure
   acknowledgement because Google Free Tier content may be used to improve
   Google products. Do not submit passwords, sensitive personal data,
   customer records or confidential client material.
7. Confirm Preview build/deployment separately; a successful CI build is not
   evidence of a deployed Preview or hosted Supabase runtime.

## Environment variables (server-side only — never VITE_)

| Variable | Used by | Notes |
|---|---|---|
| SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY | Edge Functions | Supabase runtime secrets |
| GEMINI_API_KEY | AI Agent/Image/Video | Server-side only. Text Agent model has a Free Tier; Image/Video remain paid-only and gated off |
| GEMINI_AGENT_MODEL, GEMINI_MODEL | AI Agent | Optional text model overrides |
| GEMINI_IMAGE_MODEL | AI Image Studio | Paid-only current model; keep image feature gate off |
| GEMINI_VIDEO_MODEL | AI Video Studio | Paid-only current model; keep video feature gate off |
| PROMORA_ALLOWED_ORIGINS | Agent/Image/Video/Media | Exact Preview/Worker origins; no wildcard CORS |
| STT_PROVIDER_BASE_URL/API_KEY/MODEL | legacy STT function | Whisper-compatible provider |
| STT_CREDITS_PER_MINUTE | legacy STT function | Default 0 |
| RENDER_SERVICE_URL, RENDER_SHARED_SECRET | ai-render | FFmpeg service |
| RENDER_CREDITS | ai-render | Default 0 |
| FFMPEG_PATH, FFPROBE_PATH, RENDER_FONT_PATH | render service | Binary/font overrides |

Frontend .env keeps only Supabase public values, site URL, pricing
placeholders, demo opt-in, and the three VITE AI UI gates. Image/Video also
require independent server-side kill switches. All provider keys remain on
the server.

## Tests and verification status

The PGlite security harness applies migrations 001–007 plus the compatibility
migration and covers ledger idempotency/refunds, stale recovery, task actor
ownership, client isolation, media bucket provisioning and Edge Function
contracts.

**Latest fully verified CI: commit `a8cd87a80654a059a563a7571f3ed92be70871c8`
(13 Dec 2026).** Workspace Access Tests and Workspace Auto-Provisioning
passed, including Security/RLS (**65/65 checks**), TypeScript and production
build. CI/PGlite verification is separate from hosted Supabase verification.

A Cloudflare `promora-preview` deployment for earlier commit `65a9128` was
reported successful by the PR integration. The current branch head has not
been verified on Preview. The test project's five Edge Function gate updates
were deployed separately and verified by reading their active versions; this
does not establish Preview end-to-end behavior. No live provider request or
hosted database migration was performed.

## Remaining blockers

- A non-production Supabase test project is now identified; its schema is
  incompatible with the current PR migration, so no migration has been applied.
- `gemini-3.8-flash` is listed on Google's Free Tier. The Agent remains off
  until the actual AI Studio project tier is verified. Free-tier prompts may be
  used to improve Google's products; UI + server require acknowledgement.
  Current Gemini image/video generation models remain paid-only and gated off.
- Edge Function gates are deployed on the test project; authenticated
  end-to-end behavior, Storage/RLS smoke tests and Preview integration remain
  unverified.
- A Preview Worker build/deployment succeeded; Production changes have not
  been made.
- Payments/Stripe remain untouched and on hold.


### Confirmed live credit and entitlement contracts (17 Dec 2026)

A second read-only inspection captured the deployed function bodies and the exact
columns used by the staging project. This confirms that the current hosted
credit implementation is already a coherent, different contract; the PR
migration must not replace it with the foundation implementation.

#### Entitlement storage

- `workspace_entitlements`: primary workspace key plus
  `unlimited_credits`, `feature_overrides jsonb`, audit fields.
- `user_entitlements`: user key plus `unlimited_credits`,
  `feature_overrides jsonb`, audit fields.
- There is no `feature_entitlements(workspace_id, feature, enabled, limit_value)`
  table. The PR helper that queries that table cannot run against this project.
- Before writing an adapter, inspect actual `feature_overrides` JSON values,
  all related RLS policies and grants, and the authoritative admin update path.
  Do not infer a JSON key/value contract from the column name alone.

#### Credit ledger and RPC behavior

- The live ledger stores `delta`, `reason`, `balance_after`,
  `request_id`, `reverses_transaction_id`, `usage_amount`, and
  `subject_user_id`; it does not expose `kind` or `idempotency_key`.
- `public.consume_workspace_ai_credits(uuid, integer, uuid, text)` delegates
  to `private.consume_workspace_ai_credits`. The private function checks
  authenticated workspace role, takes a workspace advisory transaction lock,
  enforces amount bounds, uses the request UUID for idempotency, and writes
  the debit to the existing ledger. It supports user-scoped and workspace
  balances plus explicit unlimited-entitlement behavior.
- `public.refund_workspace_ai_credits(uuid, text)` refunds by debit transaction
  ID, checks for an existing reversal before inserting, and uses
  `reverses_transaction_id` to prevent duplicate refunds. The ledger's
  existing reversal relationship must remain authoritative.
- `public.recover_stale_ai_generation_request(uuid, uuid)` returns
  `TABLE(recovered boolean, outcome text)`, locks a pending request, waits
  five minutes before recovery, finds the debit by workspace + request UUID,
  invokes the refund RPC, and marks the request failed. Its return type cannot
  be changed with `CREATE OR REPLACE`.
- The live `ai_generation_requests` table already carries
  `credit_transaction_id` and has a strict 64-character lowercase hex
  `prompt_hash` contract. Preserve both.

#### Adapter direction — design only, not applied

1. Keep the existing `ai_credit_transactions` ledger and call the existing
   `consume_workspace_ai_credits` / `refund_workspace_ai_credits` RPCs;
   do not introduce `kind`, `idempotency_key`, `credit_balance_of`, or
   `apply_credit_transaction` assumptions into this live schema.
2. Keep the existing single-request recovery RPC signature and result shape.
   If bulk recovery is required, add a separately named wrapper only after
   validating its security-definer ownership, service-role-only grants,
   locking and idempotency on a disposable database.
3. Implement feature checks only after the `feature_overrides` JSON contract,
   default-deny semantics, RLS and admin write path are verified. Do not create
   an implicit entitlement or treat `unlimited_credits` as feature access.
4. Keep AI Agent/Image/Video provider gates independent from entitlement checks.
   Entitlement approval must never enable a provider whose server kill switch
   is off or whose provider is not approved under the $0-only policy.
5. The next safe test is a disposable database cloned from this project's
   schema and function definitions. No hosted DDL, data changes, secret edits,
   function deployments or provider calls are authorized by this audit.

This is a compatibility design record, not a migration approval or evidence
that the adapter is implemented.


### Entitlement RLS and administrative RPC audit (17 Dec 2026)

A read-only follow-up verified row-level security and function execution grants:

- RLS is enabled on `workspace_entitlements`, `user_entitlements`,
  `ai_credit_transactions`, and `ai_generation_requests`.
- Workspace entitlement rows are readable by workspace members (including
  clients) and platform admins. User entitlement rows are readable only by
  platform admins. Browser roles are explicitly denied all access to
  `ai_generation_requests`.
- Credit transaction reads are limited to platform admins or eligible
  workspace members, and user-scoped rows are visible only to their subject
  user. Clients are excluded.
- `get_workspace_entitlements(uuid)` is executable by authenticated users
  and service role; its body checks workspace membership or platform-admin
  status before returning the workspace flags.
- `admin_set_workspace_entitlements` and `admin_set_user_entitlements`
  validate platform-admin status inside the security-definer implementation.
  They accept only JSON objects whose values are booleans and write audit
  metadata for entitlement updates.
- The public wrappers for credit consume are executable by authenticated and
  service-role roles. Refund and stale-request recovery are service-role-only
  in the public schema. The underlying debit routine also validates the
  authenticated workspace role and uses a transaction lock.
- The private workspace entitlement setter currently has a PUBLIC execute
  grant, but its security-definer body performs a platform-admin check before
  any write. Preserve this authorization check; for a future hardening change,
  narrow the grant to the intended roles after validating every caller.

No `feature_overrides` keys were present in either entitlement table at the
time of inspection. Consequently, no existing feature-key naming convention
or enabled feature could be inferred. Do not create a key or enable AI Agent
as part of the adapter without an explicit product-policy decision.

#### Adapter test requirements added by this audit

- Verify non-member and workspace-client calls to entitlement reads are
  rejected; verify workspace members can read only their own workspace.
- Verify only platform admins can invoke either entitlement setter, and that
  non-boolean JSON values are rejected.
- Verify browser roles cannot read or mutate generation-request records.
- Verify refund and stale recovery remain service-role-only, and duplicate
  debit/refund attempts remain idempotent.
- Verify missing feature keys, malformed values, and missing entitlement rows
  all resolve to disabled (fail closed).
- Do not test by changing live entitlement rows; run these cases only on a
  disposable database with synthetic users/workspaces.

### Staging migration-lineage and harness boundary (17 Dec 2026)

A fresh read-only migration inventory confirms that the hosted Staging project
has a separate migration lineage: it contains the timestamped workspace,
credit-ledger, generation-request, entitlement, task-actor, media-isolation and
workspace-provisioning migrations from 6–11 Dec 2026. It does not contain the
PR's `20261213190000_ai_backend_foundation_compatibility` migration.

The repository PGlite harness is intentionally built from the repository's
`001_initial_schema.sql` through `007_workspace_auto_provisioning.sql`, then
applies the PR compatibility migration. Its green result proves that the PR
migration works against that synthetic repository baseline. It does **not**
replay the hosted Staging migration history, reproduce all deployed function
bodies/grants, or prove compatibility with the hosted project's live schema.

Accordingly:

- Treat the green PGlite result as repository-fixture regression coverage only.
- Do not use it as a substitute for a disposable clone of the actual Staging
  schema, policies, grants, and RPC signatures.
- Do not apply the current PR migration to hosted Staging; its schema contract
  is incompatible as documented above.
- The next implementation task is a separate Staging adapter tested against
  a sanitized, reproducible fixture derived from the live schema and function
  definitions. Hosted Staging remains read-only until that work is reviewed
  and explicitly approved.


## Legacy Server Render safety gate — 17 December 2026

The legacy `ai-render` function is not compatible with the current Staging
media/request contract. Its shared `core.mjs` helpers read and write the
legacy `media` bucket and use `generation_jobs`; the observed Staging
contract uses private `workspace-media` plus `ai_generation_requests`.
Do not enable `PROMORA_LEGACY_AI_RENDER_ENABLED` until a separately reviewed
adapter or endpoint replacement is implemented and verified.

The endpoint now defaults to a fail-closed 503 response when
`PROMORA_LEGACY_AI_RENDER_ENABLED` is unset or not exactly `true`. This is
an application-level safety gate, not a claim that the legacy function has
been migrated. Enabling it manually before migration reintroduces the
known bucket/ledger incompatibility.

A replacement must use `workspace-media` for every source download and
result upload; validate each `media_assets` row against workspace and kind;
require `media_asset_inspections.validation_status = 'validated'`; validate
workspace/media-scoped object keys; use `ai_generation_requests` for actor-
scoped idempotency and stale recovery; and debit/refund only through the
transaction-ID based workspace AI credit RPCs. It must enforce
`canUseWorkspaceAi(membership.role)` at the Edge Function boundary before
service-role operations. Unknown roles and `workspace_client` fail closed.

Keep this endpoint disabled until disposable Storage API tests, request
ledger/idempotency tests, role matrix tests, renderer integration tests and
full CI pass. This code change does not authorize any Hosted Staging or
Production migration.
