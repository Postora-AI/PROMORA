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
