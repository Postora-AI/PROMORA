# PROMORA — Current Implementation & Verification Status

**Snapshot:** 7 December 2026  
**Branch:** `preview/promora-rebuild`  
**Production safety:** `main` has not been modified or deployed by this work.

This document supersedes older audit statements where they describe the frontend authentication/session work as still missing. The older reports are retained as historical findings; the implementation below reflects the current Preview branch and the latest completed CI run.

## Verified in the current Preview branch

### Authentication and session handling — implemented in code
- Uses the official `@supabase/supabase-js` client.
- Supabase session persistence, automatic token refresh, and URL callback detection are enabled.
- Login, signup, Google OAuth initiation, password-reset request, recovery-session handling, password update, verification resend, and sign-out are implemented through Supabase Auth.
- Workspace routes use an authentication guard when Supabase is configured.
- The authenticated user's workspace/platform role is loaded from the database profile, not from editable user metadata.
- Role-loading and session-restoration race conditions have regression coverage.
- Demo access is explicit opt-in; the shipped `.env.example` default is `VITE_ENABLE_DEMO_DATA=false`. An unconfigured production build is blocked rather than silently fabricating a session.

**Important limitation:** code implementation is not the same as a successful hosted authentication test. Live sign-in, OAuth provider configuration, email delivery, recovery links, refresh across real browser sessions, and remote sign-out still require a configured staging Supabase project and credentials.

### Workspace authorization / PostgreSQL RLS
- Four workspace roles are represented separately: Owner, Admin, Member, Client.
- Database policies enforce the role hierarchy and tenant boundaries.
- Client content access is assignment-scoped; review actions are constrained.
- Owner-only billing, membership administration, and protected workspace operations are covered by regression tests.
- Direct workspace/user ID reassignment and cross-workspace reads/writes are tested.

### Latest CI verification
Latest Preview Checks run: [47701038507](https://github.com/Postora-AI/PROMORA/actions/runs/47701038507)  
Latest Preview Security run: [47701038554](https://github.com/Postora-AI/PROMORA/actions/runs/47701038554)

| Suite / check | Result |
|---|---:|
| PostgreSQL security / RLS regression | 29/29 passed |
| Four-role workspace RBAC regression | 22/22 passed |
| Auth and security unit tests | 26 passed, 0 failed |
| Live Supabase-dependent auth tests | 7 skipped — blocked pending staging credentials |
| TypeScript check | PASS |
| Production build | PASS |
| Preview CI integration opt-in safety check | PASS |

Skipped live tests are not counted as passes.

### Cloudflare Preview
Latest deployment: [https://5526eaf8.promora-preview.pages.dev](https://5526eaf8.promora-preview.pages.dev)  
Commit: `ac1157e80441252178a72a406da3e2b80e7b7ebf`  
Build and deploy stages: **SUCCESS**.

## Still requires external service configuration or backend implementation

| Area | Current truthful status | Remaining work |
|---|---|---|
| Supabase hosted Auth | Code implemented; live E2E blocked | Configure staging project, providers, redirect URLs, email templates; execute skipped tests |
| Meta / Facebook / Instagram | OAuth preparation only | Server-side code exchange, encrypted token storage/refresh, Page and IG account discovery, publish endpoints, webhooks, App Review |
| AI text generation / agent runtime | UI and local templates only | Server-side provider integration, tool execution, workspace-scoped usage metering, rate limits and error handling |
| Image / video generation | Briefs and scripts only | Provider integration, secure upload/storage, render status and delivery |
| Scheduling / auto-publishing | Frontend scheduling and database foundation | Durable job runner, Cloudflare Cron/Queues or equivalent, retry/idempotency, Meta publishing |
| Analytics | Demo/sample data | Platform Insights ingestion, refresh jobs, attribution and clear data provenance |
| Payments | Checkout intentionally disabled | Provider checkout, signature-verified webhooks, idempotent subscription lifecycle, invoices and reconciliation |
| Workspace invitations | Edge Function code exists | Verify staging email delivery, invite acceptance, duplicate/inactive-user handling and end-to-end role assignment |
| Production launch | Not ready to enable | Complete live integrations, external security review, legal review, secrets/configuration and operational monitoring |

No real social account connection, model-generated result, payment, email delivery, or published post should be claimed until it is verified end-to-end against the relevant service.

## Git / deployment status
- Preview branch is 70 commits ahead of `main` and 0 commits behind at the time of this snapshot.
- The RBAC Preview pull request remains open for review; it has not been merged.
- The historical source-import pull request also remains open and should not be merged blindly because its content predates the current security remediation.
- Production `main` and its deployment remain untouched.

## Recommended next phase
1. Obtain/configure a dedicated staging Supabase project and complete the seven blocked live Auth checks.
2. Run invitation email and acceptance E2E checks in staging.
3. Implement Meta server-side OAuth/token lifecycle and publishing only after staging secrets and a test Page/Instagram account are available.
4. Build the AI provider and durable scheduling services behind server-side endpoints.
5. Add payment integration last, with verified webhook and reconciliation tests before enabling checkout.


## Batch update — 7 December 2026

### Workspace invitation hardening
- Fixed a stateless Edge Function authentication issue by explicitly validating the incoming bearer token with `auth.getUser(accessToken)`. The function no longer relies on a persisted session inside its request-scoped client.
- CORS now uses an exact origin allowlist. Untrusted origins are rejected; the function no longer substitutes the Preview origin into a response for an untrusted caller.
- Added strict JSON shape, UUID, email, and role validation; rejected unknown fields and oversized request bodies.
- Removed provider/database error details from invitation responses.
- The caller's JWT is still used for the membership insert so PostgreSQL RLS independently checks the Owner/Admin role hierarchy.
- Added automated regression coverage for origin parsing, exact-origin CORS, payload normalization, invalid IDs/emails, role escalation attempts, unknown fields, and redirect allowlisting.
- Updated the standard Auth test command so these tests run as part of `npm test`.

### Isolated Supabase test environment
- Project `postora-ai-rls-test` is `ACTIVE_HEALTHY` in `ap-south-1`.
- Seven migrations are recorded through workspace membership authority.
- Supabase Security, Performance, and Health issue checks are complete with no warning-level issues returned.
- `workspace-invite` Edge Function is active at version 2 with JWT verification enabled.
- This is an isolated RLS test project, not a production/staging customer environment. No real invitation email or hosted sign-in was sent as part of this verification.

### Meta integration UI accuracy
- Corrected setup instructions: `VITE_META_APP_ID` is a public App ID; `META_APP_SECRET` must remain server-side.
- The UI now explicitly says the current Meta flow validates the OAuth callback state only. It does not exchange the code, persist tokens, discover Pages, or connect/publish to accounts.
- The previous wording that implied tokens already land encrypted on the server has been removed.

### Verification boundary
The Edge Function deployment was verified active on the isolated test project. CI checks triggered by these commits were still running at the time this section was written; their final outcome must be read from the linked GitHub Actions runs before treating the batch as fully CI-verified. No production Supabase project or Cloudflare production deployment was modified.


## Batch update — 7 December 2026: AI generation backend foundation

### Implemented on Preview and isolated Supabase test project
- Added migration 008: atomic, workspace-locked AI credit debits with per-request idempotency; Owner/Admin/Member may spend, Client and non-members are denied.
- Added migration 009: the exposed public RPC is `SECURITY INVOKER`; the actual debit routine remains in the unexposed private schema. Supabase Security Advisor reports zero warning-level findings after this change.
- Added migration 010: backend-only AI generation request records, one-refund-per-debit ledger constraint, and service-role-only idempotent credit reversal.
- Applied migrations 008–010 to the isolated `postora-ai-rls-test` project (`nppeoxaamraysxxrgiak`). This is not Production.
- Aligned all ten migration filename version prefixes with the versions recorded by the staging migration history, and updated the PGlite harness to load the aligned paths so future CLI migration reconciliation does not mistake already-applied migrations for new ones.
- Added and deployed the `ai-generate` Supabase Edge Function, version 1, with JWT verification enabled. It validates the caller's JWT, checks workspace membership and role, claims an idempotency key, debits 5 credits, calls Google's Gemini Interactions API with `store:false`, persists successful output for safe retries, and attempts an idempotent refund if provider generation or result persistence fails.
- The model defaults to `gemini-3.8-flash` and can be overridden server-side with `GEMINI_MODEL`. The Gemini key is read only from the Edge Function secret `GEMINI_API_KEY`; it is never part of frontend code.
- Added automated tests for request validation, CORS allowlisting, Gemini response parsing, private refund permissions, and refund idempotency.

### Verification
- GitHub Preview Checks run 98: PASS.
- GitHub Preview Security run 123: PASS.
- PostgreSQL security/RLS regression: 29/29 PASS.
- Four-role RBAC and AI credit/refund regression: 29/29 PASS.
- AI endpoint helper tests: 5/5 PASS.
- Auth/security unit tests: 32 PASS, 0 FAIL, 4 SKIPPED.
- TypeScript check and production build: PASS.
- Supabase Security Advisor: 0 warning-level findings.
- Hosted Auth lifecycle/RLS integration checks: 3 SKIPPED because the dedicated CI credentials and test users/workspaces are not configured. Skips are not passes.

### Remaining verification boundary
- Cloudflare Pages `promora-preview` is deployed from the Preview branch, but its current Preview environment contains only `VITE_ENABLE_DEMO_DATA=true`; `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are absent. Production environment variables are also unset. I left these settings untouched rather than routing the Preview site into staging before Auth redirect allowlisting and a test account are verified.
- The Edge Function is deployed to the isolated Supabase test project, but a successful Gemini generation has not been demonstrated end-to-end. A valid `GEMINI_API_KEY`, a test user, and a test workspace with provisioned credits are required.
- Agent chat is now wired to call ai-generate when VITE_ENABLE_AI_GENERATION=true, a signed-in user, and an active workspace are present. Workspace selection is shared across pages, and Settings can create the first workspace. The flag defaults false in .env.example and has not been enabled on Cloudflare Preview because its Supabase target and server-side Gemini secret are not verified. Task creation, calendar scheduling, and publishing remain local previews.
- Image/video generation, Meta OAuth/token exchange, social publishing, Stripe checkout/webhooks, and subscription credit grants remain separate unfinished integrations.
- No Production database, `main` branch, or Cloudflare Production deployment was changed by this batch.


## Batch update — 7 December 2026: Preview CORS and workspace brand persistence

### CORS / invitation deployment correction
- The immutable Cloudflare Pages deployment hostname changes on each Preview deploy. The original exact-origin default only covered an obsolete branch hostname, so browser requests from the current hash-based Preview URL could fail preflight.
- Updated both AI generation and workspace invitation origin checks to allow HTTPS hash/branch subdomains of the exact `promora-preview.pages.dev` project, while rejecting nested subdomains, lookalike domains, insecure remote origins, and all other unconfigured origins.
- Updated the invitation redirect default to the stable project hostname and kept the explicit `PROMORA_ALLOWED_ORIGINS` configuration as an override.
- Redeployed `ai-generate` and `workspace-invite` to isolated Supabase project `nppeoxaamraysxxrgiak`, both active at version 4 with JWT verification enabled.

### Workspace brand profile
- Replaced the previous local-only save path for configured accounts with real workspace-scoped `brand_profiles` reads and upserts.
- Membership role is checked before editing. Workspace Owners/Admins can save; Members and Clients are read-only according to database policy.
- Demo mode remains local-only and is explicitly labelled. Logo upload remains a filename-only preview and is not represented as stored media.

### Verification
- Preview Checks run 129: PASS.
- Preview Security run 178: PASS.
- PostgreSQL security/RLS regression: 29/29 PASS.
- Four-role RBAC and credit/refund regression: 29 passed, 0 failed.
- AI endpoint helper tests: 5/5 PASS, including the dynamic Preview hostname allowlist.
- Auth/security tests: 32 passed, 0 failed, 4 skipped; 3 live Supabase integration checks skipped due absent staging credentials/users.
- TypeScript check and production build: PASS.
- Supabase Security issue check: complete, zero warning-level findings.
- Staging database read-only verification: owner-membership trigger exists; Auth users, workspaces, memberships, credit transactions, social accounts, and AI requests are currently all zero.

### Remaining boundary
- Cloudflare Pages Preview environment still lacks `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; live AI remains disabled by default. Do not enable the frontend feature flag until Preview is configured to the isolated test project and Auth redirect allowlisting is completed.
- Meta OAuth code exchange/token encryption, social publishing, image/video generation, durable scheduling, Stripe checkout/webhooks and subscription credit grants remain unfinished.
- No Production database, GitHub `main`, or Cloudflare Production deployment was changed.


## Batch update — 7 December 2026: Meta OAuth backend and account selection

### Implemented on Preview branch and isolated Supabase staging
- Added Supabase Edge Function meta-oauth, deployed to staging at Version 6. JWT verification is disabled at the gateway only because Meta must reach the OAuth callback without a user JWT; every POST action validates the Supabase bearer token and workspace Owner/Admin membership itself.
- Added one-time 256-bit OAuth state generation, SHA-256 state hashing, actor/workspace/platform binding, atomic state consumption and a short expiry.
- Added server-side authorization-code exchange and Facebook long-lived user-token exchange. Meta App Secret and access tokens are never returned to the browser.
- Added Facebook Page discovery and linked Instagram Professional account discovery using the Facebook Login / Page-linked Instagram route.
- Candidate access tokens are encrypted as an authenticated AES-256-GCM bundle while awaiting account selection. The browser receives only safe account metadata and an opaque short-lived session UUID.
- Selected account tokens are encrypted with AES-256-GCM and saved with account metadata using a service-role-only SECURITY INVOKER database RPC, so account and vault writes commit atomically.
- Added the RLS-protected public.meta_oauth_sessions table. Direct access is revoked from PUBLIC, anon and authenticated; service_role has the only table grants.
- Verified the RPC exists, service_role can execute it, and authenticated cannot execute it.
- Connected the Social Accounts UI to the Edge Function start/candidate/select actions and added real connected-status lookup. Disconnect/revocation and publishing remain unimplemented.
- Added Meta security regression tests covering state, encryption/tamper detection, callback URL validation, Graph API version validation, account candidate filtering, selection payload validation and safe callback return-URL fallback.
- Fixed a callback error path: if the frontend return URL secret is absent or invalid, Meta's callback now falls back to the configured HTTPS Preview origin instead of throwing while trying to redirect.

### Latest verification
- Preview branch head at last verification: 105e1bc9922fbf2ce73889d7ab499910d5b7b9ee
- Preview Checks and both Preview Security workflows: PASS.
- PostgreSQL Security/RLS: 29/29; four-role RBAC: 29/29.
- AI endpoint tests: 5/5; Meta OAuth security tests: 8/8.
- Auth/security: 32 passed, 0 failed, 4 skipped.
- Hosted Supabase integration: 3 skipped because staging test users/workspaces/credentials are not provisioned.
- TypeScript check and production build: PASS.
- The Meta state table contains zero test sessions; no real Meta authorization was performed.
- Cloudflare Pages Preview deployment for commit 105e1bc is successful: https://30a02921.promora-preview.pages.dev

### Remaining external blockers
- The Cloudflare Pages Preview environment currently exposes only VITE_ENABLE_DEMO_DATA=true. VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not configured there, so the browser UI remains demo-mode and cannot yet invoke the staging backend as an authenticated user.
- Meta App ID, App Secret, Graph API version, exact callback URL, frontend return URL and 32-byte token-encryption key are not verified as configured in Supabase Edge Function secrets.
- A dedicated Meta developer app, approved permissions, business verification and a test Facebook Page / linked Professional Instagram account are still required.
- Token refresh, provider revocation/disconnect, automatic publishing, insights ingestion and scheduled publishing remain future work.
- The isolated staging deployment is not a production integration. No changes were made to main or production.

### Additional batch — Meta account removal (7 December 2026)
- Added a workspace Owner/Admin-only `disconnect` action to the Meta Edge Function.
- The disconnect operation marks the selected Facebook/Instagram account as revoked, clears its token reference, and deletes its encrypted token-vault row atomically through a service-role-only SECURITY INVOKER RPC.
- The Social Accounts UI now lists each connected Page/Instagram account separately and provides an individual Disconnect action.
- Disconnect removes the credential from PROMORA; it does **not** revoke the app grant at Meta. The user may also need to remove PROMORA from Facebook Business Integrations / app settings.
- The RPC is recorded in staging migration history. Service role can execute it; authenticated cannot.
- The Edge Function is active at Version 7. Live disconnect is not exercised because staging currently has no authenticated test users or connected social accounts.
