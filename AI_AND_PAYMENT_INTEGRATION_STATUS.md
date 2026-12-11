# PROMORA — AI & Payment Integration Status

> Scope: `src/lib/store.tsx` (generators), `src/pages/Agent.tsx`, `src/pages/Studios.tsx`,
> `src/pages/AccountsAnalytics.tsx` (SEO), `src/pages/Workspace.tsx` (Subscription),
> `src/pages/Public.tsx` (Pricing), `src/pages/Admin.tsx` (Plans), `src/lib/plans.ts`.
> **Verdict: no AI provider and no payment provider is integrated. All "AI" output is local
> string templating; all payment UI is honestly disabled. Nothing charges, generates via a
> model, or verifies a webhook — because no such code exists.**

## 1. AI features

| Capability | Status | Evidence |
|---|---|---|
| AI provider integration (Gemini/OpenAI/other) | NOT IMPLEMENTED | Grep for `gemini|openai|anthropic|generativelanguage` in `src/`: only UI copy mentions ("e.g. Gemini image generation…", Studios.tsx:218; Admin integration table). Zero provider `fetch` calls — the codebase's only `fetch` is Supabase Auth. |
| Agent architecture | PARTIALLY IMPLEMENTED (UI + local simulation) | `Agent.tsx`: chat UI, task builder (dates, daily posts/videos, platforms, mode), task lifecycle (pause/resume/edit/delete/retry), 10-step pipeline visualization, usage panel. Execution is simulated: creating a task seeds local draft posts via template generators and advances a progress bar via button clicks. No agent runtime, no tool calls, no server. |
| Text generation (captions/copy) | NOT IMPLEMENTED — **local templates** | `store.tsx:122 generateCaption()` — three hardcoded template branches (Instagram/Facebook/Both) interpolating topic + brand fields. `hashtagsFor()` (line 129) — keyword extraction + fixed tag list. Used by Content Studio, Agent, SEO hub. |
| Hashtag/SEO intelligence | NOT IMPLEMENTED — local heuristics | Caption "SEO score" is a 5-rule client-side checklist (length, word count, CTA regex); best-times/trends/audience panels are hardcoded demo arrays. |
| Image generation | NOT IMPLEMENTED — briefs only | Image Studio builds an "enhanced prompt" string and shows a CSS gradient style frame; Generate opens a setup modal explaining a server key is required. No provider call, no rendered output, no R2 storage. Uploads store only the filename in local state. |
| Video generation | NOT IMPLEMENTED — scripts only | Video Studio generates template scene lists (hook/craft/reveal/end-card) with voiceover/subtitle strings and a storyboard preview. Script `.txt` export is real; rendering/publishing is not. |
| Prompt management | NOT IMPLEMENTED | Prompts live in component state (`useState`) and localStorage demo lists. No prompt library, versioning, templating server, or per-workspace prompt store (schema has no prompts table; `media_assets.prompt` is the closest field). |
| API error handling (AI) | NOT IMPLEMENTED | There are no AI API calls to handle errors from. Local generation cannot fail except empty-input validation toasts. |
| Usage & credit accounting | NOT IMPLEMENTED — local counters | `creditsUsed` is computed in `store.tsx` from local task state (base 140 + sum of task `creditsUsed`); plan allowances are constants in `plans.ts`. No ledger writes occur — and if the SQL schema were applied as-is, members could mint credits via RLS (V-05). Admin "Plans & AI Credits" edits save to `localStorage` (`promora:admin-plan-overrides`) only. |

### Demo/placeholder functions inventory (AI-adjacent)

- `generateCaption(topic, brand, platform)` — template strings, `store.tsx:122`
- `hashtagsFor(topic, brand)` — keyword + fixed-list assembly, `store.tsx:129`
- Agent task creation → seeds 7 templated drafts (`Agent.tsx` `createTask`)
- Video `script()` — four hardcoded scenes (`Studios.tsx`)
- SEO score checks — regex heuristics (`AccountsAnalytics.tsx` `SeoHub`)
- All analytics/trend/audience numbers — hardcoded arrays labelled demo

## 2. Payments & subscriptions

| Capability | Status | Evidence |
|---|---|---|
| Payment provider (Stripe/other) | NOT IMPLEMENTED | No Stripe SDK/dependency in `package.json`; grep `stripe` finds only the word in prose. No checkout session creation, no Payment Links, no gateway keys (only a commented placeholder in `.env.example`). |
| Checkout implementation | NOT IMPLEMENTED (UI-only, honestly disabled) | Pricing page (`Public.tsx:105ff`) and Subscription page (`Workspace.tsx`) open a modal: "Payments aren't active yet — PROMORA has no connected payment gateway… we never simulate a payment." Buttons record a "notify me" toast. No money can move. |
| Webhook verification | NOT IMPLEMENTED | No webhook endpoint exists; no signature verification code. |
| Subscription activation | NOT IMPLEMENTED | `subscriptions` table exists in SQL only; no code reads/writes it. Plan state in UI is a hardcoded "Free (demo)". |
| Billing management (portal) | NOT IMPLEMENTED | "Manage billing" button shows an informational toast. |
| Seat/workspace billing | NOT IMPLEMENTED | Plan definitions (`plans.ts`) carry workspace/account limits as display constants; nothing enforces them server-side (no server). |
| Payment failure handling | NOT IMPLEMENTED | No payment attempts exist to fail. |
| Invoices & reconciliation | NOT IMPLEMENTED | No invoice code, no reconciliation, no dunning. |
| Prices | Placeholder | `VITE_PRICE_*` env vars default to `TBD` (`supabase.ts:24–28`, `plans.ts`); Free shows `$0`. No final prices are invented anywhere — verified. |

**Classification:** UI-only payment flows exist (pricing pages, upgrade modals, subscription dashboard) and are explicitly **not** a payment integration. Any future implementation must add: gateway SDK server-side, Checkout Session creation, signature-verified webhooks, idempotent `subscriptions` updates, and RLS fixes so clients cannot write plan/credit rows (V-05).

## 3. Summary

AI: interface-complete, engine-absent (local templates). Payments: presentation-complete, rail-absent (disabled checkout). Both are honestly labelled in-product; neither must be represented as functional to customers or auditors until server-side integrations are built and verified end-to-end.


## Addendum — 7 December 2026: server-side text generation

The following changes supersede the earlier "AI provider not implemented" and "usage & credit accounting not implemented" rows above:

| Capability | Updated status | Evidence / boundary |
|---|---|---|
| Gemini text generation endpoint | IMPLEMENTED IN STAGING | Supabase Edge Function ai-generate, version 2, active with JWT verification. Uses the Gemini Interactions API; GEMINI_API_KEY remains server-side. |
| Workspace authorization | IMPLEMENTED | Validates Supabase user JWT and workspace membership; Owner/Admin/Member allowed; Client and non-members denied. The database debit RPC independently enforces role membership. |
| Credit debit | IMPLEMENTED | 5 credits per text request, atomic workspace lock, request UUID idempotency, no overdraft. |
| Refund / retry protection | IMPLEMENTED | Backend-only generation request ledger; successful results are cached for replay; service-role-only refund function reverses a debit at most once. |
| Prompt privacy | IMPLEMENTED | Stores a SHA-256 prompt hash rather than raw prompt text; Gemini Interactions request uses store:false. |
| Frontend Agent integration | WIRED BUT GATED | Agent chat invokes ai-generate when VITE_ENABLE_AI_GENERATION=true and a signed-in active workspace exists. Settings now creates/selects workspaces; the flag defaults false until Preview's Supabase target and Gemini secret are verified. Task/calendar/publishing remain preview-only. |
| Live Gemini verification | BLOCKED / NOT VERIFIED | Requires a valid GEMINI_API_KEY secret plus a staging test user, workspace membership, and provisioned credits. No successful live model call is claimed. |
| Image/video generation | NOT IMPLEMENTED | Existing image briefs and video scripts remain previews. |
| Payments | NOT IMPLEMENTED | Checkout and webhook flows remain disabled. |

### Staging and CI evidence
- Migrations 008–010 applied to isolated project postora-ai-rls-test (nppeoxaamraysxxrgiak), not Production.
- Supabase Security Advisor: 0 warning-level findings after changing the public debit wrapper to SECURITY INVOKER.
- PostgreSQL security/RLS: 29/29 passed.
- Four-role RBAC + credit/refund: 29/29 passed.
- AI endpoint validation/CORS/response parsing: 5/5 passed.
- Auth/security unit tests: 32 passed, 0 failed, 4 skipped.
- TypeScript and production build: passed.
- Live hosted Auth tests remain skipped until CI staging credentials and test accounts/workspaces are provisioned.

The endpoint uses Google's current Interactions API, which Google recommends for new Gemini integrations; its stateless request mode uses store:false. This does not make the whole Agent autonomous: there are no tool integrations, campaign scheduler, or social publishing side effects yet.


### Addendum — 7 December 2026: workspace brand persistence and Preview CORS

- Brand Profile now reads and upserts `public.brand_profiles` for the active workspace. The UI checks membership role and only allows Owner/Admin edits; Member/Client access is read-only. Demo mode remains local-only.
- AI generation and invitation Edge Function CORS now accept secure immutable/hash Preview subdomains belonging only to `promora-preview.pages.dev`. The invitation redirect default now uses the stable project hostname. Both functions were redeployed to the isolated Supabase project at version 4 with JWT verification enabled.
- CI for Preview commit `f230d80be7559ccb34df25c0b6a38b8c77a61b95`: TypeScript/build passed; PostgreSQL security/RLS 29/29; Four-role RBAC 29/29; AI helper 5/5; Auth/security 32 passed, 4 skipped; live integration 3 skipped.
- A read-only Staging database check confirms the workspace-owner membership trigger is active. No users/workspaces/credit entries/social accounts/AI requests exist yet, so live Gemini and Meta OAuth cannot be end-to-end tested.


## Addendum — 7 December 2026: Meta OAuth backend

Meta is no longer only a browser-side OAuth preparation stub on the latest Preview branch. A server-side integration foundation has been implemented and deployed to the isolated Supabase staging project.

| Capability | Updated status | Evidence / boundary |
|---|---|---|
| OAuth start and one-time state | IMPLEMENTED IN STAGING | Owner/Admin-bound workspace session, 256-bit random state, SHA-256 stored hash, expiry and atomic consumption. |
| Server-side code exchange | IMPLEMENTED IN CODE | Meta app secret stays in Edge Function secrets; authorization code and long-lived user token exchange happen server-side. Live provider call not verified. |
| Facebook Page discovery | IMPLEMENTED IN CODE | Fetches authorized Pages; browser receives only safe metadata. Requires Meta app permissions and real test user. |
| Instagram Professional discovery | IMPLEMENTED IN CODE | Discovers linked Instagram Professional accounts through the Facebook Login / Page-linked account route. Instagram Login is not implemented. |
| Token encryption | IMPLEMENTED IN STAGING | AES-256-GCM with random 96-bit IV; selected account token stored encrypted. |
| Account persistence | IMPLEMENTED IN STAGING | Service-role-only SECURITY INVOKER RPC saves social account metadata and encrypted token in one transaction. |
| Browser account selection | WIRED IN PREVIEW CODE | Social Accounts UI calls start/list/select endpoints and reads connected account metadata. Current Pages Preview is demo-mode because its Supabase URL/publishable key are not configured. |
| Token refresh / disconnect / provider revocation | NOT IMPLEMENTED | Requires expiry lifecycle, secure refresh job and revocation flow. |
| Automatic publishing / insights | NOT IMPLEMENTED | No publish worker, durable scheduler or metrics ingestion yet. |
| Live Meta OAuth verification | BLOCKED / NOT VERIFIED | Meta App ID/secret, Graph API version, exact callback/return URLs, encryption key, approved permissions and a test Page/IG account remain external prerequisites. |

The Supabase Edge Function is active at Version 4 on the isolated staging project. The OAuth state table is RLS-enabled and inaccessible to anon/authenticated roles; only service_role has table privileges. The account-save RPC is executable by service_role and not by authenticated. These checks do not prove a real Meta login or publishing operation.

Payments remain disabled and are not affected by this batch.

| Local Meta disconnect | IMPLEMENTED IN STAGING | Owner/Admin-only endpoint marks the selected Meta account revoked and deletes the encrypted token row atomically. This does not revoke the app grant from Meta itself. |


### Addendum — 8 December 2026: Content Studio AI wiring

- `src/pages/Studios.tsx` now invokes the authenticated `ai-generate` Edge Function for Content Studio caption/hashtag generation.
- The request is scoped to the active workspace, uses a fresh UUID idempotency key, and is charged through the existing server-side AI credit ledger (5 credits per request).
- Provider errors do not silently fall back to local templates; the UI reports failure instead of presenting simulated output as AI.
- The feature remains gated by `VITE_ENABLE_AI_GENERATION=true`, a configured Preview Supabase client, an active workspace, and the server-side `GEMINI_API_KEY`.
- GitHub Actions run #240 passed TypeScript/production build and security/authentication checks for commit `e2c2c365c4f740cf969b7db0a003d3f9c37dc77b`. A successful live Gemini request is not yet claimed.


### 8 December 2026 — AI Studio integration update

- Content Studio invokes the workspace-authenticated `ai-generate` Edge Function for Gemini captions and hashtags. The UI now parses the requested CAPTION/HASHTAGS sections correctly and no longer labels this live-AI path as demo.
- Video Studio concepts and four-scene scripts now use the same authenticated Gemini text endpoint. This creates AI-assisted planning/script output only; it does not render an MP4.
- Added `ai-image-generate`, a JWT-protected Supabase Edge Function using Gemini image generation (`gemini-3.1-flash-image` by default). It verifies workspace membership, allows Owner/Admin/Member (not Client), debits 20 workspace credits, validates the returned PNG/JPEG/WebP signature, and refunds credits on provider failure.
- Image Studio now calls this endpoint and can preview/download a generated image. Image bytes are returned for the current browser session only; persistent Storage/library saving is not yet wired.
- The new image Edge Function is deployed to the staging Supabase project as version 1 with JWT verification enabled. The function requires the existing server-side `GEMINI_API_KEY`; live generation is not yet verified because the Preview environment flag and provider secret availability have not been confirmed.
- GitHub Actions run #249 passed TypeScript/production build and the security/authentication suite at commit `23f287a8f62025d62f096e4f2316ddb64e0ce1a4`. The later package-script update adding the image-specific tests is awaiting its own CI run.
- Supabase staging still has no `workspace-media` bucket or `media_asset_inspections` table. No media Storage migration was applied.


### 8 December 2026 — AI Image + Video backend rollout

- Deployed `ai-image-generate` to Supabase staging, version 1, JWT verification enabled. Uses Gemini image model `gemini-3.1-flash-image` by default, checks workspace role, consumes 20 credits, validates returned image signatures, and refunds failed provider attempts.
- Deployed `ai-video-generate` to Supabase staging, version 2, JWT verification enabled. Uses Gemini Interactions API model `gemini-omni-1.2-flash` by default for a 6-second 720p clip, checks workspace role, consumes 100 credits, validates MP4 signature, and refunds failed provider attempts.
- Image Studio now calls the image endpoint and supports in-session preview/download. Video Studio now calls the video endpoint after a four-scene script and supports MP4 playback/download.
- Preview Pages project configuration now has `VITE_ENABLE_AI_GENERATION=true`; demo mode remains false. Production deployment configuration was not changed. A fresh Preview build is required for the new flag to appear in the deployed frontend.
- Video provider model availability and live output remain unverified. The Google Gemini Developer API's retired Veo models are not used; Omni availability depends on the configured Gemini project. Provider usage is billed separately by Google; a user must explicitly click Generate/Render.
- Both generated image and video are currently temporary browser-session outputs. Persistent private media storage/library integration remains pending because the staging Storage bucket and validation ledger are not yet deployed.
- CI run #255 passed build and security checks, including 3/3 AI video request/signature tests. CI run #256 is validating the latest response-parser hardening.
