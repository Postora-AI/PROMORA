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
