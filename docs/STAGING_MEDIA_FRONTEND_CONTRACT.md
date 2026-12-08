# Staging Media Frontend Contract (Recovery PR)

Date: 2026-12-08
Scope: contract design only, based on recovered Active Staging source and current frontend source. This document does not change the frontend runtime or hosted Staging resources.

## Gate before implementation

The current Frontend media engine is not compatible with the recovered Staging contracts. Keep these features labelled unavailable / not end-to-end verified until an adapter is implemented and contract tests pass. Do not deploy Edge Functions, apply migrations, change Storage policy, or alter Staging bucket configuration as part of this work.

## 1. Shared invocation rules

- Use the configured Supabase client and its authenticated user session; never send a service-role key from the browser.
- Preserve workspace scoping: every request carries the active `workspace_id`; the server independently verifies the user and membership.
- Treat non-2xx responses as errors and preserve the server's stable `error` code for UI mapping.
- Do not infer job polling semantics from an idempotency key. A request being idempotent does not mean the endpoint is a resumable job API.
- Persist a stable UUID request ID per logical generation operation before the first request. Reuse it only when retrying the same operation; create a new UUID for a genuinely new operation. Do not pass editor-local IDs such as `clip-…` unless they are valid UUIDs.
- Do not log access tokens, signed URLs, uploaded media bytes, or provider credentials.

## 2. Upload protocol: `media-storage`

All direct browser uploads must be replaced by this server-authorized workflow unless a separately reviewed architecture decision explicitly approves another flow.

### Step A — create upload

Authenticated `POST` to `media-storage`:

```json
{
  "action": "create_upload",
  "workspace_id": "<uuid>",
  "kind": "image | video | brief",
  "content_type": "approved MIME type",
  "size_bytes": 12345
}
```

Allowed kind/MIME combinations from deployed source:
- image: JPEG, PNG, WebP, GIF
- video: MP4, QuickTime
- brief: PDF

The deployed maximum file size is 52,428,800 bytes (50 MiB). Success is HTTP 201 and returns `media_id`, `storage_key`, `bucket: workspace-media`, `signed_url`, `token`, expiry, maximum size and expected content type. The server creates the `media_assets` row and a pending `media_asset_inspections` row before issuing the signed upload capability.

### Step B — upload bytes

Use Supabase Storage's signed upload API with the exact returned path, signed URL/token and content type. Never invent a storage key or upload into a different bucket. A successful byte upload is not yet a validated media asset.

### Step C — complete and validate

Authenticated `POST` to `media-storage`:

```json
{
  "action": "complete_upload",
  "workspace_id": "<uuid>",
  "media_id": "<uuid>"
}
```

The server checks the expected size and detects the actual content type from file signatures. A mismatch is rejected and the uploaded object is removed. Only a successful response with `validation_status: validated` makes the asset eligible for download.

### Step D — obtain download URL

Authenticated `POST`:

```json
{
  "action": "create_download",
  "workspace_id": "<uuid>",
  "media_id": "<uuid>"
}
```

The server returns a signed URL valid for 60 seconds and only for validated media. Do not persist the signed URL as a durable asset identifier; persist `media_id` / `storage_key` and request a fresh URL when needed.

### Frontend migration implications

- Replace `supabase.storage.from('media').upload(...)` with the above lifecycle.
- Replace `signedMediaUrl(storageKey)` direct bucket signing with `create_download` by `media_id`. The server checks the asset's workspace and inspection state.
- Update callers to retain the returned `media_id` alongside the storage key. Do not assume the key alone is sufficient to call the secure download endpoint.
- Audit every other direct bucket read/write call before removing or changing Storage policies.

## 3. Video generation: `ai-video-generate`

Authenticated JSON `POST` fields accepted by the recovered validator (unknown fields are rejected):

```json
{
  "workspace_id": "<uuid>",
  "request_id": "<uuid>",
  "prompt": "At least 8 characters",
  "aspect_ratio": "9:16",
  "duration_seconds": 15,
  "resolution": "720p"
}
```

Rules:
- `request_id` must be a UUID.
- `duration_seconds` must be 10 or 15 (default 15).
- `aspect_ratio` must be `9:16` or `16:9`.
- `resolution` may be `240p`, `480p`, `720p`, or `1080p`.
- Prompt length is 8–4000 characters.
- The endpoint performs the provider operation within the request; it is not a status-polling API.
- Success is HTTP 200 with `request_id`, `media_id`, `storage_key`, `signed_url`, `mime_type`, `size_bytes`, duration, resolution, aspect ratio, and persistence metadata. There is no `status: succeeded` response field.
- Reusing a request ID is conflict protection, not job resumption. Duplicate/in-progress requests return HTTP 409 with a stable error code; do not poll the same POST expecting status to change.
- The generated object is stored in private `workspace-media`; the response's `signed_url` is short-lived. Retain `media_id` and `storage_key`, then obtain a fresh URL via `media-storage/create_download` if necessary.

### Editor compatibility decisions needed

- The editor currently exposes more aspect ratios than the deployed video function accepts. The UI must either restrict the video-generation choices to the supported two ratios or explicitly show that unsupported choices cannot be generated; do not silently coerce the user's chosen ratio.
- The editor currently hardcodes 15 seconds for generation. That is supported. If 10 seconds is exposed later, it must be sent as `duration_seconds: 10`.
- Convert editor clip identity into a persisted UUID request ID. The conversion must be stable across retries of that same clip-generation attempt, but new when the user explicitly regenerates.
- Consume the direct successful response. Remove the `pollMediaFunction` loop for this synchronous endpoint.
- Treat HTTP 409 as a conflict requiring recovery UI (for example, locate the existing media result through an approved read API), not as a reason to repeatedly POST.

## 4. Image generation with a source image: `ai-image-generate`

The recovered function is an image-generation endpoint with optional reference-image input. It is not a separate, proven general-purpose image-edit endpoint.

Authenticated JSON `POST` fields:

```json
{
  "workspace_id": "<uuid>",
  "request_id": "<uuid>",
  "prompt": "At least 8 characters",
  "aspect_ratio": "1:1",
  "source_media_id": "<optional image media UUID>"
}
```

- Allowed ratios: `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `4:5`, `5:4`, `9:16`, `16:9`, `21:9`.
- The only source-image field is `source_media_id`; it must reference an image belonging to the same workspace and available in `workspace-media`.
- `client_request_id`, `source_asset_id`, and `image_data_url` are not accepted by this validator.
- Success returns a stored image with `media_id`, `storage_key`, `signed_url`, `image_data`, and metadata.
- Duplicate request IDs return HTTP 409; this is not a pollable job.
- The function creates the generated `media_assets` and validated `media_asset_inspections` records itself.

### Product decision required

Before mapping the current “AI image edit” UX to this endpoint, confirm whether the intended behavior is “generate a new image using the selected image as a visual reference” or “edit the existing image while preserving its identity/content.” The deployed function's source proves the former request shape and reference-image input; it does not establish a dedicated edit contract. Do not relabel or silently replace the user's requested edit semantics.

## 5. Server STT and rendering

The current frontend calls `ai-stt-transcribe` and `ai-render`, but neither slug exists in the recovered eight-function Active Staging inventory. No request contract is specified here because there is no deployed source to ground one. Keep browser SpeechRecognition/manual captions and local browser export separate from these unverified server capabilities.

## 6. Required contract tests before runtime changes

1. Upload: valid create-upload payload returns bucket `workspace-media`, media UUID and signed upload capability.
2. Upload: reject unsupported MIME-kind combinations, zero/oversized files, invalid workspace IDs and unknown request fields.
3. Upload: complete-upload rejects size mismatch, signature mismatch, duplicate completion and missing inspection; validated assets alone can be downloaded.
4. Upload: cross-workspace media IDs cannot be completed or downloaded.
5. Video: valid UUID request ID + supported duration/ratio/resolution accepted; prefixed IDs, `client_request_id`, `duration_sec`, unsupported ratios and unknown keys rejected.
6. Video: success is handled as a completed synchronous response; no status polling is performed.
7. Video: HTTP 409 duplicate/in-progress is surfaced as conflict, not retried indefinitely.
8. Image: source media must be an image in the same workspace; reject `source_asset_id` and `image_data_url`; preserve request ID idempotency.
9. Frontend: generated and uploaded media retain `media_id`; all private downloads use fresh server-issued signed URLs.
10. Regression: browser-only rendering, manual captions, editor timeline operations and remove/regenerate clip behavior remain intact.

## 7. Explicit non-actions

- No frontend runtime code changed in this contract document commit.
- No Staging SQL, migration, Edge Function, Storage bucket/policy, secret, or Cron changed.
- No Production or `main` changes.
- No live publishing activation.
- No Stripe, checkout, billing, or payment setup.
