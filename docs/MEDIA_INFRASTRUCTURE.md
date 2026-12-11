# PROMORA Media Infrastructure — Implementation & Staging Guide

Real server-side AI media pipeline. **No provider keys exist in frontend
code.** Every generation path runs in a Supabase Edge Function, charges
credits server-side before work starts, validates provider output by
magic bytes (never by extension/claims), stores results in private
Supabase Storage, and fails closed with a clear configuration error when
a provider is not configured. Nothing is faked: an unconfigured provider
returns `503 provider_not_configured`, never demo output.

## Architecture

```
Browser (VideoEditor / Image Studio)
  └─ supabase.functions.invoke ──► Edge Functions (Deno, service role)
        ├─ ai-video-generate ──► video provider (REST, server env only)
        ├─ ai-image-generate ──► Gemini image output (server-side API key)
        ├─ ai-image-edit     ──► Gemini image input/output (REST), or legacy OpenAI-compatible edits
        ├─ ai-stt-transcribe ──► Whisper-compatible STT provider
        └─ ai-render         ──► FFmpeg render service (server/render-service)
  ◄─ signed URLs to private `media` bucket objects
```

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

## Batch 1 — Real AI video generation (`ai-video-generate`)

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

## Batch 3 — Real text-to-image + iterative editing (`ai-image-generate`, `ai-image-edit`)

- `ai-image-generate` accepts `{workspace_id, client_request_id, prompt, style, aspect_ratio}`. It does not accept or require an upload. Authentication and workspace membership are checked before provider access. `GEMINI_API_KEY` + `GEMINI_IMAGE_MODEL` configure Gemini's image-output model; image bytes are required in the response before success is returned.
- `ai-image-edit` accepts an owned `source_asset_id` or a validated PNG/JPEG/WebP data URL (the server first stores uploads as private source assets). DB ownership + workspace-prefixed Storage key are validated; arbitrary image URLs are rejected. Generated and uploaded source assets can be re-edited by ID without downloading/re-uploading.
- Both Edge Functions support all 10 production aspect ratios, use `generation_jobs` idempotency, charge via server-side `spend_credits`, store every successful version as a fresh private `media_assets` row, and link edits with `source_asset_id`. No original object is overwritten. Provider failures/invalid bytes do not return a success asset and trigger idempotent refunds.
- Gemini uses `POST https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_IMAGE_MODEL}:generateContent` with the `x-goog-api-key` header, `responseModalities: [TEXT, IMAGE]`, `imageConfig.aspectRatio`, and optional inline source image input. Output is sniffed and MIME-checked (PNG/JPEG/WebP, ≤25MB).
- Legacy OpenAI-compatible multipart edit provider remains available for `ai-image-edit` only when Gemini secrets are absent (`IMAGE_PROVIDER_BASE_URL/API_KEY/MODEL`). It supports PNG/JPEG source edits. New image generation is Gemini-backed; an unconfigured Gemini provider returns 503 before a job/charge.
- The UI loads workspace-owned images with expiring signed URLs, supports optional PNG/JPEG/WebP uploads, displays newly generated/edit results immediately, and lists prior versions for preview, download, and re-edit. In local demo mode no generated image is fabricated.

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

Verified **locally against real PostgreSQL semantics** (PGlite harness,
`npm run test:security`, 36/36 after migration 006):

- Migrations 001–006 apply cleanly; RLS on every workspace-scoped table
  including `generation_jobs`; cross-workspace reads denied both
  directions; member writes to jobs denied (service-role only).
- Credit spend/refund idempotency (replays apply once), member
  self-refund denial, ledger immutability, concurrent-spend safety via
  the atomic `apply_credit_transaction` ledger (unique idempotency keys).
- Job idempotency (`unique(workspace_id, client_request_id)`), media
  provenance chain (`provider`, `source_asset_id`, `meta`).

Verified **locally with real binaries** (`npm run test:render`, 5/5;
`npm run test:functions`): FFmpeg MP4/WebM output probe-validated,
container sniffing, Gemini request/response parsing, aspect validation, and SRT/VTT generation.

**Requires a staging Supabase project (not yet available — SKIPPED, not
faked):** applying migrations 001–006 to a hosted project, Storage
bucket/policy enforcement on the real `storage` schema (policies are
defined in 003 and skipped on PGlite, which has no `storage` schema),
Edge Function JWT/service-role behaviour, live provider calls, and
end-to-end authenticated upload/download. Do not claim these pass until
run against staging with real test accounts.

### Staging verification checklist (run when staging exists)

1. Create isolated staging project; apply 001→006 in order.
2. Create two test users + workspaces A/B; confirm cross-workspace
   denial for tables, jobs, credits, and `media` bucket objects
   (direct URL + signed URL) in both directions.
3. `supabase secrets set` the provider variables below (staging only).
4. Deploy functions: `ai-video-generate ai-image-generate ai-image-edit ai-stt-transcribe ai-render`.
5. Start render service (`docker build server/render-service`) with
   `RENDER_SHARED_SECRET`; set `RENDER_SERVICE_URL` accordingly.
6. Live smoke: 15s clip generation (validate stored file with ffprobe),
   image edit from a library asset (source unchanged, new asset linked),
   STT on a known speech clip (compare cues to reference transcript),
   server MP4 + WebM renders (probe + sniff), credit ledger audit for
   charge/refund pairs, idempotent replay of each client_request_id.
7. Negative tests: wrong-workspace asset id, external image URL,
   oversized/wrong-container uploads, expired JWT.

## Environment variables (server-side only — never `VITE_`)

| Variable | Used by | Notes |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | all functions | auto-injected by Supabase runtime |
| `VIDEO_PROVIDER_BASE_URL/API_KEY/MODEL` | ai-video-generate | REST contract above |
| `VIDEO_PROVIDER_RESOLUTIONS` | ai-video-generate | default `480p,720p,1080p` |
| `VIDEO_CLIP_CREDITS` | ai-video-generate | default 25 |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | ai-image-generate + ai-image-edit | model must support Gemini image output and image input for edits |
| `IMAGE_GENERATION_CREDITS` | ai-image-generate | default 10 |
| `IMAGE_EDIT_CREDITS` | ai-image-edit | default 10 |
| `IMAGE_PROVIDER_BASE_URL/API_KEY/MODEL` | ai-image-edit | Optional legacy OpenAI-compatible edits fallback; PNG/JPEG only |
| `STT_PROVIDER_BASE_URL/API_KEY/MODEL` | ai-stt-transcribe | Whisper-compatible |
| `STT_CREDITS_PER_MINUTE` | ai-stt-transcribe | default 0 |
| `RENDER_SERVICE_URL`, `RENDER_SHARED_SECRET` | ai-render | FFmpeg service |
| `RENDER_CREDITS` | ai-render | default 0 |
| `FFMPEG_PATH`, `FFPROBE_PATH`, `RENDER_FONT_PATH` | render service | binary/font overrides |

Frontend `.env` keeps only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
`VITE_SITE_URL`, pricing placeholders, and the demo opt-in. The former
`VITE_VIDEO_GEN_ENDPOINT` / `VITE_STT_ENDPOINT` / `VITE_IMAGE_EDIT_ENDPOINT`
variables are **removed** — browser-visible provider endpoints are no
longer used anywhere.

## Tests

- `npm run typecheck` · `npm run build`
- `npm run test:media` — editor/credit pure logic (11 pass, 3 skipped-live)
- `npm run test:auth` — 26 pass, 7 skipped-live (hosted Supabase absent)
- `npm run test:security` — 36/36 on PGlite (migrations 001–006)
- `npm run test:functions` — image prompt/aspect validation, Gemini request/response parsing, WebP sniffing, plus existing validator/subtitle tests
- `npm run test:render` — 5/5 real FFmpeg renders (needs an ffmpeg
  binary: `FFMPEG_PATH`, `ffmpeg-static`, PATH, or `imageio-ffmpeg`)
- Live provider tests: **SKIPPED — missing configuration** until staging
  credentials exist (see checklist above). Nothing is reported as passed
  that was not executed.

## Remaining blockers (external, by design)

- No hosted Supabase staging project/credentials in this environment:
  migrations cannot be applied live, Storage policies cannot be exercised
  against the real `storage` schema, Edge Functions cannot be deployed.
- No AI provider credentials (video / image / STT): live generation,
  transcription and editing remain honestly “not connected” until
  `*_PROVIDER_*` secrets are set on staging.
- Render service must be deployed wherever `ai-render` runs
  (`RENDER_SERVICE_URL`); the Dockerfile is provided but nothing is
  deployed from this repo automatically.
- Payments/Stripe: untouched and on hold per project instruction.
