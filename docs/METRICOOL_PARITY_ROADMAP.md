# PROMORA × Metricool — Product Parity & Differentiation Roadmap

Date: 2026-12-10  
Status: Product audit and implementation plan; this document does not claim that planned features are implemented.

## Product direction

Preserve every existing PROMORA capability and its current product identity. Add the useful capabilities users expect from Metricool, then differentiate through an AI-first creation-to-growth workflow that is simpler and more capable. Metricool is a benchmark, not a template to copy.

Non-negotiable constraints:
- Keep existing PROMORA content, features, routes, and user workflows; extend rather than replace.
- Preserve the Black–Red Glass design language and responsive behavior.
- Keep workspace data isolated by authenticated user and selected workspace; enforce authorization in Postgres/RLS and server functions, not only in the UI.
- Do not present demo, local-preview, queued, or unconfigured-provider output as live data or successful actions.
- Work on a feature branch and Draft PR. Do not merge to `main), deploy Production, activate publishing cron, or change live data without explicit authorization and passing validation.
- Stripe, checkout, billing activation, and payment setup remain on hold until the user explicitly authorizes them after all other work.

## Metricool benchmark

Metricool's current product is organized around:
1. Analytics and competitor tracking
2. Planning and publishing
3. Unified Inbox
4. Reporting and shareable dashboards
5. SmartLinks / link-in-bio
6. Ads and campaign management

Additional workflow capabilities include platform-specific post adaptation, best-time recommendations, bulk scheduling / content lists, approval and collaboration, AI text assistance, and integrations such as Canva and Google Drive.

Primary references:
- https://help.metricool.com/get-to-know-metricool-p0zdh
- https://help.metricool.com/getting-started-with-metricool-im4va
- https://metricool.com/ultimate-social-media-manager-guide/
- https://metricool.com/planner/
- https://help.metricool.com/competitor-analysis-ouhue

## PROMORA source audit (feature/auth-email-verification-hardening ancestry)

### Existing product surfaces found in source
- AI Agent / campaign planning
- Content Studio and draft workflow
- AI Image Studio
- AI Video Studio / video editor
- Content Calendar, Scheduled Posts, Drafts, Published Posts
- Social Accounts
- Analytics
- SEO & Hashtags / Marketing Intelligence
- Brand Profile, Notifications, Workspace Settings, Profile, Help Center
- Agency/workspace roles, client assignment and review workflow
- Admin surfaces for users, workspaces, entitlements, credits, integrations, audit and security

### Important implementation truth
The presence of a page or UI does not prove a live integration. Current source and branch audit notes show:
- Analytics currently labels its dataset as demo; live social metrics require connected accounts and provider data.
- SEO/hashtag generation and caption scoring have local functionality; competitor research is a placeholder awaiting a real research source.
- Social-account UI is workspace-scoped, but Meta OAuth token exchange is not fully wired through the frontend in the reviewed integration notes.
- Calendar stores workspace schedule metadata; it does not itself publish. Publishing cron is inactive and live automatic publishing is not verified.
- AI Agent campaign planning is draft/planning oriented; a complete live autonomous runner is not verified.
- AI image/video infrastructure exists, but provider-backed generation and end-to-end production behavior must be verified separately.
- No dedicated user-facing Unified Inbox, SmartLinks product, full Reports hub, or Ads manager route was found in the reviewed app routes.
- Current verified social connection scope is primarily Facebook Pages and Instagram; additional networks must not be shown as connected until supported.

## Feature parity matrix

| Capability | PROMORA source status | Recommended action |
|---|---|---|
| Content planning / calendar | Present; workspace-backed schedule metadata | Improve filters, list/board views, bulk actions, recurring content lists, platform-specific previews |
| Publishing / auto-publish | Worker source exists; activation and live end-to-end flow not verified | Reconcile Meta OAuth, scopes, token vault, worker, retry/idempotency, cron, observability before enabling |
| Analytics | UI exists; demo data currently labelled | Build provider-backed cross-channel metrics, post-level insights, audience growth, date comparisons |
| Competitor analysis | Placeholder UI | Build public-data tracking with source/collection timestamps, platform limitations, trend summaries and AI recommendations |
| Hashtag / SEO intelligence | Local generator/scoring exists | Add evidence-based trend data, saved sets, keyword/topic suggestions and performance feedback |
| Unified Inbox | No dedicated route found | Add only after Meta messaging permissions/webhooks, secure token access, conversation RLS and reply audit are ready |
| Reports / dashboards | Demo CSV export only; no full report hub found | Create client-ready branded PDF/PPT, scheduled delivery and shareable read-only dashboards |
| SmartLinks | No product route found | Build workspace-owned link pages, themes, QR codes, click analytics, custom domains as later scope |
| Ads management | No product route found | Start with read-only Meta Ads insights; campaign creation/changes require explicit scopes, spend guardrails and audit trail |
| AI assistant | AI Agent and content tools exist; full execution not verified | Add context-aware assistant grounded in workspace data, approvals and explainable actions |
| Platform coverage | Primarily Meta in reviewed UI | Add channels in stages only when OAuth, publishing, analytics and inbox APIs are verified |
| Agency collaboration | Workspace roles, assignments and approvals exist | Improve client dashboards, approval queues, activity feed, white-label reports and per-client automation |

## Recommended delivery sequence

### Phase 0 — Stabilize and prove the foundation (highest priority)
1. Reconcile the open Draft PR stack and mergeability before stacking more product work.
2. Close the remaining database-level workspace isolation gaps, including the previously identified Notifications membership predicate.
3. Finish and verify email confirmation / SMTP delivery without weakening confirmation.
4. Complete Meta OAuth end-to-end with least-privilege scopes and secure token storage.
5. Verify real AI provider calls, media persistence, usage accounting, and failure/refund behavior.
6. Verify scheduler + publishing worker lifecycle in isolated Staging; keep cron disabled until all safety tests pass.

### Phase 1 — Metricool essentials with strong PROMORA UX
1. Real Analytics dashboard and per-post insights.
2. Competitor tracker and evidence-backed AI insights.
3. Best-time-to-post recommendations based on actual account data.
4. Advanced calendar: platform-specific composition, bulk scheduling, reusable queues, approval status filters.
5. Branded client reporting and shareable read-only dashboards.

### Phase 2 — Engagement and growth
1. Unified Inbox for supported Meta channels, including assignment, saved replies, internal notes and audit history.
2. SmartLinks builder with click analytics and QR code support.
3. Hashtag/topic trend intelligence and content performance feedback loops.

### Phase 3 — Advanced marketing suite
1. Meta Ads read-only analytics, then guarded campaign operations only after explicit authorization.
2. Additional social channels one by one, each with verified OAuth, publishing, metrics and platform-specific behavior.
3. Deeper agency automation, white-label reporting and client self-service.

## Differentiators that can make PROMORA better

- One brief → AI campaign strategy → captions and channel variants → image/video assets → approval → schedule → publish → measure → AI learning loop.
- Workspace-aware AI: understands each client's brand voice, offers, audience, past results and approved assets.
- Explainable recommendations: show which metrics support a recommendation; never fabricate trends or best posting times.
- Smart automation with human approval, safe retries, idempotency, clear logs and an immediate pause control.
- Agency-first UX: one workspace switcher, client health overview, pending approvals, workload and report delivery.
- Fast, uncluttered interface: progressive disclosure, keyboard shortcuts, bulk actions, reusable templates and excellent mobile workflows.

## Acceptance gates for every feature

A feature is not complete merely because a route or mock UI exists. It must have:
- Real data source or a clearly labelled preview state
- Workspace-scoped database access and RLS / server-side authorization
- Role-policy and cross-tenant negative tests
- Loading, empty, error, retry and disconnected states
- TypeScript, unit/security tests and production build passing
- Browser QA at desktop and mobile sizes
- Staging integration verification where external providers are involved
- No unapproved Production, publishing, payment, or credential changes

## Explicitly out of scope for now

- Stripe, checkout, subscription activation, payment setup and billing implementation.
- Turning on automatic publishing or Ads spend without explicit authorization and completed safety gates.
- Claiming any provider-backed feature is live when credentials, permissions, data, or end-to-end tests are missing.
