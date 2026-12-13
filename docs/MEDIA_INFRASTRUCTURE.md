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

### Staging verification checklist (not executed)

1. Positively identify an isolated non-production Supabase project. Do not
   infer safety from a historical project reference.
2. Apply the existing migrations 001–007 in order, then
   20261213190000_ai_backend_foundation_compatibility.sql. Do not apply
   the AI feature migrations from the separate modern PR #8/#9 lineage.
3. Verify workspace roles owner/admin/member/client; clients must not read,
   create, update or delete AI Agent task records.
4. Verify one ai_credit_transactions ledger, debit idempotency, one refund
   per debit, and stale-request recovery.
5. Verify the old private media bucket is unchanged and workspace-media
   is provisioned privately through the Storage API. Test signed uploads,
   signature validation and signed downloads.
6. Deploy ai-agent, ai-image-generate, ai-video-generate and media-storage
   with JWT verification enabled. Set only server-side Gemini secrets after
   the account-specific $0 quota has been confirmed.
7. Keep VITE_ENABLE_AI_IMAGE_GENERATION, VITE_ENABLE_AI_VIDEO_GENERATION,
   PROMORA_AI_IMAGE_GENERATION_ENABLED and PROMORA_AI_VIDEO_GENERATION_ENABLED
   false: the current Gemini image/video generation models have no free tier.
   No live image/video provider smoke test is permitted under the $0-only policy.
8. The Agent uses `gemini-3.8-flash`, which Google lists as Free Tier eligible.
   Keep the master AI switch off until the specific AI Studio project is verified
   to remain on Free Tier with no billing upgrade attached. The free-tier limits
   are account/project-specific and may change.
9. Before sending any campaign brief, the UI and Edge Function both require an
   explicit privacy acknowledgement. Google states Free Tier content may be
   used to improve its products. `store:false` does not override that policy.
   Do not submit passwords, sensitive personal data, customer records, or
   confidential client material. Review Google's current Gemini API terms.
10. Test image generation/editing, 15-second video clips, native 720p/1080p,
    and verify that 240p/480p are rejected before any credit debit.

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

**Latest CI for branch head `d6ae0335de478e77b2d2b1ea7456d829c2f6b7cb`
(13 Dec 2026): passed.** Workspace Access Tests and Workspace
Auto-Provisioning passed. The latter includes workspace provisioning,
workspace regression, Security/RLS (**64/64 checks**), TypeScript and
production build. This is disposable PGlite/CI verification, not hosted
Supabase verification.

A Cloudflare `promora-preview` deployment for earlier commit `65a9128` was
reported successful by the PR integration. The later code/docs commits have
not been verified on Preview. That earlier Worker deployment does not mean
Supabase Edge Functions or the AI provider were deployed or enabled. No live
provider request or hosted database migration was performed.

## Remaining blockers

- No verified non-production Supabase connection; no live migration applied.
- `gemini-3.8-flash` is listed on Google's Free Tier. The Agent remains off
  until the actual AI Studio project tier is verified. Free-tier prompts may be
  used to improve Google's products; UI + server now require acknowledgement.
  Current Gemini image/video generation models are paid-only; their independent
  server/UI gates remain false. No live provider request has been made.
- Hosted Supabase migration, Edge Function deployment, Storage/RLS smoke tests
  and authenticated end-to-end checks remain unverified.
- A Preview Worker build/deployment succeeded; Production changes have not
  been made.
- Payments/Stripe remain untouched and on hold.
