# PROMORA Meta Insights Integration

Status: source recovery and permission preparation only. This document does not claim that Meta App Review, OAuth, or live Insights ingestion is complete.

## Current Staging findings

- The connected Supabase Staging project has an active `meta-oauth` Edge Function (deployed version 9).
- Its deployed source includes OAuth state hashing/one-time consumption, encrypted candidate storage, account selection, token-vault persistence, and disconnect handling.
- That deployed source was not present in the inspected GitHub source tree. The current PR recovers the deployed source into `supabase/functions/meta-oauth/` so future changes can be reviewed and deployed reproducibly.
- The function's environment configuration requires `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_API_VERSION`, `META_REDIRECT_URI`, `META_FRONTEND_RETURN_URL`, `META_TOKEN_ENCRYPTION_KEY`, and the Supabase service configuration. Secret values are not readable through the available project inspection and were not changed.
- No connected social-account rows or recent `meta-oauth` Edge Function requests were found in the inspected Staging snapshot/log window. This is not evidence of a successful live connection.

## Insights permissions

The recovered OAuth function now requests these permissions:

| Platform | Requested scopes |
|---|---|
| Facebook Pages | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `read_insights` |
| Instagram Professional | `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights` |

Requesting a permission does not grant Advanced Access. Before customer accounts can use Insights, the Meta App may need App Review/Advanced Access and Business Verification or Tech Provider verification, depending on the app/business configuration. Users must also have the required Page task (ANALYZE for Page Insights).

Existing connections do not automatically gain newly requested scopes. They must be re-authorized after the Meta app permissions are approved. Publishing access and Insights access must be reported separately in the UI.

## API and data handling rules

- Use the configured `META_GRAPH_API_VERSION`; do not hardcode an API version in the worker.
- Facebook Page Insights requires explicit metric names and `read_insights` plus `pages_read_engagement`. Meta documents a 90-day maximum window for Page Insights requests, and Page Insights may be unavailable for Pages below 100 likes.
- Instagram account Insights requires an explicit metric list and aggregation period. Use only metrics supported by the active Graph API version and account/media type.
- Meta deprecated a number of Page Insights metrics for all API versions effective June 15, 2026. The ingestion worker must use current metric names and treat an invalid/deprecated metric as unavailable rather than substituting zero.
- Meta data is not necessarily real-time: many Page metrics refresh roughly daily. Store `observed_at` and `fetched_at`, and show freshness to the user.
- Handle provider permission errors, rate limits, unsupported metrics, empty data, pagination, and expired/revoked tokens as distinct states.
- Do not store raw provider payloads or access tokens in the browser. Read tokens only from the server-side token vault, decrypt in the worker, and never log token values.
- Persist normalized observations through the server/service role into `social_metric_snapshots`; authenticated browser roles are read-only and subject to workspace RLS.

## Next implementation gates

1. Confirm Meta App ID/secret, redirect URI, Graph API version, token encryption key, and allowed frontend origins are configured without exposing secret values.
2. Confirm App Review/Advanced Access for `read_insights` and `instagram_manage_insights`.
3. Re-authorize a controlled test Facebook Page and Instagram Professional account.
4. Implement the server-side Insights sync worker with idempotent upserts, rate-limit handling, and bounded date windows.
5. Run a controlled live sync and compare returned values with Meta's own Insights UI before declaring Analytics live.

## Official Meta references

- https://developers.facebook.com/docs/insights/overview/
- https://developers.facebook.com/docs/insights/get-started
- https://developers.facebook.com/docs/graph-api/reference/insights/
- https://developers.facebook.com/docs/graph-api/reference/shadow-ig-user/insights
- https://developers.facebook.com/docs/development/release/tech-providers/
