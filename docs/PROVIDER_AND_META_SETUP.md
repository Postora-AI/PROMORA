# PROMORA — Live Provider & Meta Setup Guide (blockers and exact requirements)

Status: the application code paths are implemented and unit/integration tested with
fakes at the provider boundary. **No live provider workflow is claimed working** until
the credentials below are supplied and a real staging request succeeds. When a provider
is unconfigured, Edge Functions fail closed with HTTP 503 and the UI shows an honest
"not configured" state — demo content is never presented as a real generation.

## 1. AI providers (Edge Function server-side secrets)

Set these as **Supabase Edge Function secrets** (never `VITE_*`, never in git):

| Secret | Used by | Notes |
|---|---|---|
| `VIDEO_PROVIDER_URL`, `VIDEO_PROVIDER_KEY` | `ai-video-generate` | Any OpenAI-compatible/async video generation API honoring prompt + duration (10/15s) + aspect ratio. |
| `IMAGE_PROVIDER_URL`, `IMAGE_PROVIDER_KEY` | `ai-image-edit` | Image-to-image edit endpoint accepting an instruction + source image. |
| `STT_PROVIDER_URL`, `STT_PROVIDER_KEY` | `ai-stt-transcribe` | Speech-to-text endpoint returning timed segments/words. |
| `RENDER_SERVICE_URL`, `RENDER_SHARED_SECRET` | `ai-render` | URL of the deployed FFmpeg render service (`server/render-service`, Docker in repo) + shared secret. |

Verification per provider: deploy functions to a **staging** Supabase project, apply
migrations `001`–`005`, run one real generation per type, confirm the asset lands in
private workspace-prefixed storage, credits debit once, and failures refund once.
Then un-skip the live tests (`tests/media` live cases, `tests/auth` live cases).

## 2. Hosted Supabase staging (required for live verification)

Needed: a staging project (URL + anon key for `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`,
service-role key **only** inside Edge Functions). Apply migrations in order, create the
private `media` bucket (policies are in `001`/`003`/`005`), deploy `supabase/functions/*`.
This unblocks: 7 skipped live-auth tests, cross-tenant hosted RLS/storage tests.

## 3. Meta OAuth & social publishing (not live; cron intentionally disabled)

Exact requirements before any controlled test publish:
1. A Meta developer app with Facebook Login + Instagram Graph API products approved,
   app secret + app ID stored server-side (`META_APP_SECRET` Edge Function secret;
   `VITE_META_APP_ID` is public and may be set in frontend env).
2. Redirect URI registered: `https://<staging-project-ref>.supabase.co/functions/v1/meta-oauth/callback`
   (the `meta-oauth` Edge Function from the PR #7/#8/#9 stack must first be ported —
   schema `meta_oauth_sessions` + encrypted token storage + state validation).
3. A controlled test Facebook Page + linked Instagram Business account (Business Manager test assets).
4. Permissions: `pages_show_list`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish` (app-review dependent).
5. Token handling: exchange code→token server-side, encrypt at rest (vault/KMS), store
   refresh/expiry metadata, revocation on disconnect. Tokens must never reach frontend code.
6. Publishing worker: idempotent job claims (same pattern as `generation_jobs`),
   approval gate enforced server-side, retry with backoff, failures surfaced for manual retry.
7. **Cron stays disabled** until a separate explicit authorization; scheduling must
   default to Approval Required for the first live tests.

Until 1–4 exist, account cards correctly display "Not connected" and no publish action
can succeed — by design.

## 4. Payments

On hold by owner instruction. No Stripe keys, checkout, or billing activation anywhere
in this branch; plan prices are admin-configurable placeholders. Do not add payment
credentials to any env file until separately authorized.
