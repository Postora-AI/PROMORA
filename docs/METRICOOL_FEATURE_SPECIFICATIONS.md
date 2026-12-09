# PROMORA Metricool-Parity Feature Specifications

Status: implementation-ready product specification; no application code or provider integration is changed by this document.

This specification extends `METRICOOL_PARITY_ROADMAP.md`. Preserve all existing PROMORA routes, features, content, and Black–Red Glass visual language. New modules must reuse the authenticated workspace context and fail closed when workspace access is unresolved.

## Product UX principles

- One global workspace/client switcher; every new module displays the active workspace.
- Use progressive disclosure: show the key action and useful summary first, then advanced filters and controls.
- Keep preview/demo data visibly labelled. Never blend preview metrics with provider-backed metrics.
- Every provider-dependent view has connected, disconnected, permission-missing, loading, empty, stale-data, and error states.
- Provide desktop power-user affordances (saved filters, bulk actions, keyboard-friendly controls) without making mobile workflows second-class.
- Use accessible contrast, keyboard navigation, clear focus states, and responsive layouts consistent with Black–Red Glass.

## 1. Analytics & Reports

### User outcomes
A user can understand account growth, compare performance over a selected period, identify top and weak posts, and export a client-ready report.

### MVP
- Date range with previous-period comparison and timezone shown explicitly.
- Per-connected-account overview: followers/subscribers, reach/impressions, engagement, video views, profile visits, and clicks only where the provider exposes the metric.
- Post-level table with platform, publish time, format, reach/views, interactions, engagement rate, and source timestamp.
- Filters for client/workspace, account, platform, campaign, format, and date.
- Report builder with selected metrics, date range, brand identity, notes, and PDF export.
- Clearly identify unavailable metrics rather than substituting zero.

### Data contract
Persist normalized observations with `workspace_id`, `social_account_id`, provider, metric key, metric value, period start/end, provider timestamp, fetched timestamp, and source metadata. Enforce unique idempotent keys for provider/account/metric/period. Keep raw provider payloads server-side and minimize personal data.

### Acceptance
- Every metric traces to a provider response and fetch timestamp.
- Workspace A cannot query Workspace B's accounts or observations, including by changing IDs.
- Rate limits, partial responses, deleted posts, and expired tokens are handled without fabricating values.
- Tests cover role permissions, tenant isolation, aggregation boundaries, timezone/daylight-saving edges, and export access.

## 2. Competitor Intelligence

### User outcomes
A user can track a competitor's public presence, compare observable trends, and turn findings into content ideas.

### MVP
- User manually adds a public profile URL/handle and platform.
- Store only data available through permitted official APIs or compliant public sources.
- Show collection time, source, coverage limitations, and last successful refresh.
- Compare public posting frequency, formats, visible engagement, and topic themes only when observable.
- AI summarizes patterns with links/evidence and labels hypotheses as hypotheses.

### Safety and accuracy
- No login-wall circumvention, private data collection, scraping that violates platform terms, or claims of private audience/follower demographics.
- Do not imply that public engagement counts equal reach or impressions.
- If a platform does not expose a metric, show “not available” and explain why.

### Acceptance
- Each insight has source and timestamp.
- Competitor records are workspace-scoped and deletable by authorized roles.
- AI cannot invent competitor metrics; generated claims must be grounded in collected observations.

## 3. Unified Inbox

### User outcomes
A team can triage supported messages/comments, assign conversations, collaborate, and reply without leaving PROMORA.

### MVP scope
Start with Facebook Page and Instagram professional-account conversations/comments only after required Meta app review, permissions, webhooks, and token-vault access are verified.

- Inbox queue with unread/assigned/status filters.
- Conversation detail with message history and supported media.
- Assignment, internal notes, saved replies, and status changes.
- Reply action with explicit sending state and provider response.
- Audit log for assignment, status, and outbound replies.

### Security
- Browser clients never read token-vault secrets.
- Server functions validate the caller, workspace membership, role, connected account ownership, provider permissions, and conversation scope on every operation.
- Clients see only conversations explicitly assigned or otherwise permitted by policy.
- Webhook signatures, replay protection, idempotency, retention, and deletion rules are required.

### Acceptance
- No “sent” success state until provider confirms the send.
- Duplicate webhook deliveries do not duplicate messages.
- Negative tests cover cross-workspace IDs and unauthorized roles.
- Unsupported channels are not displayed as connected.

## 4. SmartLinks

### User outcomes
A workspace can publish a branded link-in-bio page and understand aggregate click performance.

### MVP
- Workspace-owned page with editable title, avatar/logo, theme, and ordered links.
- Mobile-first public page with accessible controls.
- Link enable/disable, scheduling, and destination validation.
- QR code generation and aggregate click counts by link/day/referrer category where lawful and available.
- Optional UTM builder.

### Security and privacy
- Slug uniqueness and safe reserved-word handling.
- Validate schemes and block dangerous destinations.
- Avoid collecting unnecessary personal identifiers; disclose analytics/cookie behavior.
- Public page reads only published public fields; workspace editor remains protected by RLS.

### Acceptance
- Public visitors cannot read drafts or workspace-private metadata.
- Workspace users cannot edit another workspace's page by changing the slug or ID.
- Click tracking is rate-limited and resilient to bot traffic.

## 5. Ads Intelligence

### Initial scope: read-only
- Begin with Meta Ads account connection and read-only campaign/ad-set/ad performance where official permissions permit.
- Show spend, impressions, clicks, CTR, CPC, CPM, conversions and ROAS only when returned by the provider and when attribution definitions are visible.
- Include currency, account timezone, attribution window, and data freshness.
- No campaign creation, budget changes, or spend activation in this phase.

### Later guarded operations
Campaign edits require a separate explicit authorization, permission review, spend limits, confirmation step, audit trail, and kill switch. Never silently create or increase spend.

## 6. Smart Publishing & Content Operations

Extend the existing calendar rather than replacing it:
- Platform-specific previews and validation before scheduling.
- Bulk import with dry-run validation and row-level error report.
- Reusable content queues and recurring schedules.
- Best-time suggestions based on the connected account's own historical data and minimum sample thresholds.
- Approval status filters and clear distinction between approved, scheduled, queued, publishing, published, failed, and needs-attention.
- Retry only idempotent, eligible failures; never blindly duplicate a post.

## 7. AI Marketing Brain

The assistant may use only workspace-authorized brand profile, approved assets, drafts, published content, and provider-backed analytics. It should:
- Generate a campaign brief, channel-specific variants, and a proposed schedule.
- Explain recommendations with the exact metrics/date range used.
- Ask for approval before publishing, replying, or changing ads.
- Distinguish observed facts, estimates, and suggestions.
- Respect workspace role permissions and never expose another client's context.

## Delivery order and release gates

1. Complete existing authentication, workspace/RLS, Meta OAuth, AI-provider, media, and scheduler validation first.
2. Ship provider-backed Analytics MVP and report export.
3. Ship public-data Competitor Intelligence with explicit source/coverage labels.
4. Ship Smart Publishing improvements based on actual account history.
5. Ship Unified Inbox after Meta permissions/webhooks and server-side authorization are verified.
6. Ship SmartLinks as a separately permissioned workspace product.
7. Ship read-only Ads Intelligence; defer write/spend operations to a separately approved phase.

For every phase: add migrations only after schema review; include RLS and cross-tenant negative tests; add loading/empty/error/disconnected states; run typecheck, unit/security tests, production build, and browser QA; verify in isolated Staging. No production deployment, live publishing activation, Ads spend, or payment changes are authorized by this specification.

## Explicitly excluded

Stripe, checkout, subscription activation, billing setup, live ad spend, and enabling the publishing cron remain out of scope until separately authorized.
