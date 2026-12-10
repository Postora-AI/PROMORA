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
| Video request identifiers | Sends `client_request_id` containing a prefixed key such as `clip-…` | Requires UUID `request_id` | Both the field name and identifier format differ; the deployed validator rejects the current frontend payload. |
| Video duration / aspect ratio | Sends `duration_sec`; editor supports ten aspect ratios | Reads `duration_seconds`; validator accepts only `9:16` and `16:9` | Duration field differs; several editor aspect ratios are rejected by the deployed validator. |
| Video response / retry | Polls until response `status` is `succeeded` or `failed` | Success response contains `storage_key` and metadata but no `status`; a repeated request ID returns HTTP 409 (`video_already_generated_use_new_request_id` or `request_in_progress`) | The current caller does not recognize the successful response and its next poll receives a conflict instead of a resumable job result. |
| Image editing | Calls `ai-image-edit`; sends `client_request_id` and either `source_asset_id` or `image_data_url` | Active inventory contains `ai-image-generate`, not `ai-image-edit`; deployed image generator expects `request_id` and `source_media_id` | Slug and payload contract do not match. |
| Server STT | Calls `ai-stt-transcribe` | No such slug in the eight Active Staging functions | Server STT call cannot resolve to a deployed function. |
| Server rendering | Calls `ai-render` | No such slug in the eight Active Staging functions | Server rendering call cannot resolve to a deployed function. |
| Storage bucket | Frontend directly uploads/signs URLs via bucket `media` | Recovered media functions and deployed Staging inventory use private bucket `workspace-media` | Direct browser upload/download calls target a bucket name that does not match Staging. |
| Storage validation workflow | Frontend directly uploads to Storage, then separately inserts `media_assets` | `media-storage` requires `create_upload` → signed upload → `complete_upload` validation → `create_download` | Frontend bypasses the deployed server-side inspection/validation lifecycle; it cannot satisfy the deployed workflow's expected `media_asset_inspections` state. |
| Generated video download | Frontend ignores returned `signed_url` and calls `signedMediaUrl(storage_key)` against bucket `media` | `ai-video-generate` returns a signed URL from `workspace-media` | Even after fixing the video request contract, the current download helper still points at the wrong bucket. |

## Evidence locations

Frontend:
- `src/lib/mediaEngine.ts`: `invokeMediaFunction` (function invocation and error handling), `pollMediaFunction` (status polling), `generateClipRemote` (video payload), `editImageRemote` (image-edit slug/payload), `transcribeWithServer` (STT slug/form payload), `renderExportServer` (render slug/payload), `uploadMediaObject` and `signedMediaUrl` (bucket `media`).
- `src/lib/metaOAuth.ts` and `src/pages/AccountsAnalytics.tsx`: build the OAuth URL and validate callback state only; the callback explicitly says server-side token exchange is still required and no token is stored.
- `src/pages/Agent.tsx`: campaign task creation and chat are local planning previews, not calls to the deployed `ai-agent` Edge Function. The UI copy itself says backend AI execution requires provider configuration.

Recovered Active Staging source:
- `supabase/functions/ai-video-generate/ai-video-security.mjs`: accepts only `workspace_id`, UUID `request_id`, `prompt`, `aspect_ratio`, `duration_seconds`, and `resolution`; only `9:16` and `16:9` ratios are accepted.
- `supabase/functions/ai-video-generate/index.ts`: successful response includes `storage_key` but not a `status: succeeded` field; duplicate requests return HTTP 409 rather than a polling status; storage uses `workspace-media`.
- `supabase/functions/ai-image-generate/index.ts`: expects `request_id` and `source_media_id`; storage uses `workspace-media`.
- `supabase/functions/media-storage/index.ts`: bucket constant is `workspace-media`; actions are `create_upload`, `complete_upload`, and `create_download`. `create_upload` creates the media row and pending inspection record; `complete_upload` checks expected size and detected content signature before marking the asset validated; `create_download` issues a short-lived signed URL only for validated assets.

The Active Staging inventory remains the eight functions documented in `STAGING_EDGE_FUNCTION_RECOVERY.md`. The absence of `ai-image-edit`, `ai-stt-transcribe`, and `ai-render` from that inventory is an inventory comparison, not a claim about any other Supabase project.

## Other product integrations not yet end-to-end wired

- **Meta OAuth frontend:** `src/pages/AccountsAnalytics.tsx` builds a browser-side Meta authorization URL using `VITE_META_APP_ID`, stores a one-time CSRF nonce in `sessionStorage`, and validates the callback. The callback handler only displays that authorization was received; it does not call the deployed `meta-oauth` function. The frontend helper explicitly states that it does not exchange the authorization code or call Graph API. Therefore the existing frontend flow is not end-to-end connected.
- **Meta OAuth Staging backend:** the recovered `meta-oauth` function has implemented `POST action=start`, `POST action=candidates`, `POST action=select`, `POST action=disconnect`, and `GET /callback` routes. The start action expects a bearer token and `workspace_id` plus `platform`; it returns `authorization_url`. The callback performs the authorization-code exchange server-side, fetches candidate Pages/accounts, stores candidate data encrypted, and redirects with a short-lived `meta_session`. The candidates action expects `session_id`; select expects the session and candidate identifiers; disconnect expects `social_account_id`. This is a backend protocol, not proof the current frontend invokes it. The Staging environment must also have the required Meta app, redirect, Graph API version, and token-encryption configuration before these paths can operate.
- **AI Agent:** `src/pages/Agent.tsx` creates local planning previews using browser timers and local store updates. It does not invoke the deployed `ai-agent` function. Its UI copy correctly describes backend AI execution as awaiting provider configuration. The current screen is a planning/demo workflow, not autonomous server-side execution.
- **Workspace invitations:** the recovered `workspace-invite` function accepts authenticated `POST` requests with `workspace_id`, `email`, and `role`; it verifies the caller with Supabase Auth, requires workspace Owner/Admin membership, restricts Admin invitations to Member/Client roles, sends the email invitation, and inserts the membership using the caller JWT so RLS independently enforces the hierarchy. The request is capped at 4 KiB and the configured redirect must be allow-listed. Frontend call-site tracing is now conclusive: `src/pages/Workspace.tsx` renders a demo Team & roles panel; its “Invite member” button only displays a toast saying real invites activate with real accounts. It does not collect an email/role or invoke `workspace-invite`. Therefore there is currently no end-to-end invitation flow in this frontend.

## Detailed media contract

The exact request/response protocol and required contract tests for the recovered `media-storage`, `ai-video-generate`, and `ai-image-generate` functions are documented in [STAGING_MEDIA_FRONTEND_CONTRACT.md](./STAGING_MEDIA_FRONTEND_CONTRACT.md). The corresponding `ai-agent` and `workspace-invite` request contracts, frontend gaps, and product safety requirements are in [STAGING_AGENT_INVITE_FRONTEND_CONTRACT.md](./STAGING_AGENT_INVITE_FRONTEND_CONTRACT.md). These are source-grounded implementation specifications, not evidence that the frontend has been adapted or that hosted Staging has been changed.

## Safe next steps

1. Agree one canonical request/response contract for each media operation.
2. Decide whether the frontend should use the `media-storage` signed-upload/download protocol or a separately approved direct Storage policy.
3. Replace the demo-only Team & roles panel with a real invitation form and call the `workspace-invite` Function only after confirming the intended Owner/Admin/Member/Client UX and RLS behavior.
4. Connect the Meta frontend to the existing server-side `meta-oauth` protocol; do not move Meta App Secret or access tokens into browser code.
5. Reconcile database tables and migration history before changing the deployed function implementation.
6. Add contract tests that assert exact slugs, request fields, response fields, polling semantics, and bucket names.
7. Only after those checks pass, prepare a separate staging deployment plan for explicit approval.

## Actions deliberately not taken

- No Staging SQL, migration, function, Storage policy/bucket, secret, or Cron changes.
- No Production or `main` changes.
- No live publishing or worker activation.
- No secret values read.
- No Stripe, checkout, billing, or payment setup.
