# Staging ↔ Frontend Edge Integration Audit

Date: 2026-12-08

Scope: read-only comparison of the PROMORA frontend on `arena/05371413-promora` with the eight Active Edge Functions recovered byte-for-byte from the Staging project in this PR. This document records source-contract mismatches; it does not authorize or perform a deployment.

## Executive finding

The recovered Edge Function source is authentic, but the current frontend media adapter is not contract-compatible with the deployed Staging function inventory. In particular, the video request/response protocol differs, the frontend targets three function slugs that are not deployed, and the frontend uses a different Storage bucket name.

**Do not treat media generation, image editing, server STT, or server rendering as end-to-end verified. Do not deploy or migrate to resolve these mismatches until a deliberate contract and schema reconciliation is approved.**

## Verified mismatches

| Area | Frontend source | Recovered Active Staging source | Impact |
|---|---|---|---|
| Video generation slug | `ai-video-generate` | `ai-video-generate` | Slug matches, but the request/response protocol does not. |
| Video request identifiers | Sends `client_request_id` | Validates/reads `request_id` | Request identifier is not supplied under the field the deployed function expects. |
| Video duration | Sends `duration_sec` | Reads `duration_seconds` | Duration field does not match. |
| Video polling | Polls until response `status` is `succeeded` or `failed` | Successful handler response returns `storage_key` and metadata, but no `status` field | Frontend can continue polling a completed job and eventually report it as still running. |
| Image editing | Calls `ai-image-edit`; sends `client_request_id` and either `source_asset_id` or `image_data_url` | Active inventory contains `ai-image-generate`, not `ai-image-edit`; deployed image generator expects `request_id` and `source_media_id` | Slug and payload contract do not match. |
| Server STT | Calls `ai-stt-transcribe` | No such slug in the eight Active Staging functions | Server STT call cannot resolve to a deployed function. |
| Server rendering | Calls `ai-render` | No such slug in the eight Active Staging functions | Server rendering call cannot resolve to a deployed function. |
| Storage bucket | Frontend directly uploads/signs URLs via bucket `media` | Recovered media functions and deployed Staging inventory use private bucket `workspace-media` | Direct browser upload/download calls target a bucket name that does not match Staging. |

## Evidence locations

Frontend:
- `src/lib/mediaEngine.ts`: `invokeMediaFunction` (function invocation and error handling), `pollMediaFunction` (status polling), `generateClipRemote` (video payload), `editImageRemote` (image-edit slug/payload), `transcribeWithServer` (STT slug/form payload), `renderExportServer` (render slug/payload), `uploadMediaObject` and `signedMediaUrl` (bucket `media`).
- `src/lib/metaOAuth.ts`: explicitly documents that the browser module builds the OAuth URL and validates callback state only; it does not exchange authorization codes or store tokens.
- `src/pages/Agent.tsx`: campaign task creation and chat are local planning previews, not calls to the deployed `ai-agent` Edge Function. The UI copy itself says backend AI execution requires provider configuration.

Recovered Active Staging source:
- `supabase/functions/ai-video-generate/index.ts`: request fields include `request_id` and `duration_seconds`; successful response includes `storage_key` but not a `status: succeeded` field; storage uses `workspace-media`.
- `supabase/functions/ai-image-generate/index.ts`: expects `request_id` and `source_media_id`; storage uses `workspace-media`.
- `supabase/functions/media-storage/index.ts`: bucket constant is `workspace-media`; actions are `create_upload`, `complete_upload`, and `create_download`.

The Active Staging inventory remains the eight functions documented in `STAGING_EDGE_FUNCTION_RECOVERY.md`. The absence of `ai-image-edit`, `ai-stt-transcribe`, and `ai-render` from that inventory is an inventory comparison, not a claim about any other Supabase project.

## Safe next steps

1. Agree one canonical request/response contract for each media operation.
2. Decide whether the frontend should use the `media-storage` signed-upload/download protocol or a separately approved direct Storage policy.
3. Reconcile database tables and migration history before changing the deployed function implementation.
4. Add contract tests that assert exact slugs, request fields, response fields, polling semantics, and bucket names.
5. Only after those checks pass, prepare a separate staging deployment plan for explicit approval.

## Actions deliberately not taken

- No Staging SQL, migration, function, Storage policy/bucket, secret, or Cron changes.
- No Production or `main` changes.
- No live publishing or worker activation.
- No secret values read.
- No Stripe, checkout, billing, or payment setup.
