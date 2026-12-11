# PROMORA Meta Insights Integration

Status: source recovery and permission preparation only. This document does not claim that Meta App Review, OAuth, or live Insights ingestion is complete.

## Current Staging findings

- The connected Supabase Staging project has an active `meta-oauth` Edge Function (deployed version 9).
- Its deployed source includes OAuth state hashing/one-time consumption, encrypted candidate storage, account selection, token-vault persistence, and disconnect handling.
- That deployed source was not present in the inspected GitHub source tree. The current PR recovers the deployed source into `supabase/functions/meta-oauth/` so future changes can be reviewed and deployed reproducibly.
- The function's environment configuration requires `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_API_VERSION`, `META_REDIRECT_URI`, `META_FRONTEND_RETURN_URL`, `META_TOKEN_ENCRYPTION_KEY`, and the Supabase service configuration. Secret values are not readable through the available project inspection and were not changed.
- No connected social-account rows or recent `meta-oauth` Edge Function requests were found in the inspected Staging snapshot/log window. This is not evidence of a successful live connection.

## Branch database prerequisites (not deployed)

The analytics branch now includes migration `008_meta_oauth_sessions_and_account_rpcs.sql`:

- `meta_oauth_sessions` is service-role-only and stores hashed OAuth state plus encrypted candidate data.
- `save_meta_social_account` atomically upserts the social account and encrypted token-vault row.
- `disconnect_meta_social_account` revokes the account and removes its encrypted token; repeated disconnect requests are safe.
- `upsert_social_metric_snapshot` is the service-role-only write path matching the expression-based idempotency index from migration 007.

The migration is source-controlled and covered by the local PGlite security harness. It has **not** been applied to Staging or deployed. Do not enable the live OAuth/Insights flow until the migration is reviewed and explicitly applied in the intended environment.

The Meta OAuth CORS fallback now includes the current Preview Worker origin. If `PROMORA_ALLOWED_ORIGINS` is explicitly configured, it must also include that exact origin. The Edge Function source change has not been deployed.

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

## Server-side Insights sync worker (source only; not deployed)

The branch now includes `supabase/functions/meta-insights-sync/index.ts` and pure normalization helpers/tests:

- Accepts only POST requests and requires both the configured service-role bearer credential (for the Supabase Edge gateway) and a separate `x-meta-insights-secret` shared secret. It does not expose browser CORS. It also enforces a 2 KB request-body cap even when `Content-Length` is absent.
- Account enumeration is stable and bounded: requests accept an optional integer `account_offset` (0–100,000), sort by account ID, fetch 101 rows to detect another page, process at most 100 accounts per invocation, and return `next_account_offset` when more remain. Continue with that offset from a trusted scheduler; a single-account request cannot be combined with a non-zero offset.
- Reads only connected Facebook/Instagram accounts and their matching encrypted token-vault rows; decrypts tokens in the function and never returns or logs them.
- Defaults to a seven-day UTC range and rejects invalid, reversed, or greater-than-90-day windows.
- Uses the configured Graph API version, bounded pagination, request timeouts, and bounded retries for rate-limit/temporary server responses. It adds Meta's HMAC `appsecret_proof` to server-side Graph API requests. Invalid pagination URLs fail closed rather than silently truncating results. One account's failure does not prevent other accounts from syncing.
- Current conservative mapping: Facebook `page_post_engagements` to `engagement`; Instagram `reach`, `profile_views`, `website_clicks`, and `accounts_engaged` to their normalized supported keys. It intentionally does not relabel Page media views or follows as reach/follower totals.
- Persists each normalized observation through the service-only `upsert_social_metric_snapshot` RPC. Invalid/expired provider tokens mark only the affected connected account as `expired` to prevent repeated failing sync attempts. Provider error text and raw payloads are not returned to callers.
- Pure and mocked integration tests cover date bounds, metric allowlists, numeric normalization, Graph pagination host/version checks, bounded account offsets, HMAC token proof, multi-page Graph responses, bounded 429 retry behavior, and sanitized invalid-token errors. No live Meta request is needed for these tests.

The worker source has **not** been deployed or invoked against Meta. Before scheduling or manually invoking it, configure `META_INSIGHTS_SYNC_SECRET` and ensure `META_APP_SECRET` is present in Edge Function secrets and provide both required headers from a trusted server-side scheduler. Do not place either credential in browser code. The deployed gateway must retain JWT verification so the service-role bearer passes the platform check; the extra shared secret is independently checked by the function.

## Next implementation gates

1. Confirm Meta App ID/secret, redirect URI, Graph API version, token encryption key, sync secret, and allowed frontend origins are configured without exposing secret values.
2. Confirm App Review/Advanced Access for `read_insights` and `instagram_manage_insights`.
3. Re-authorize a controlled test Facebook Page and Instagram Professional account.
4. Verify metric availability for the configured Graph API version and the connected test account types.
5. Run a controlled live sync and compare returned values with Meta's own Insights UI before declaring Analytics live.

## Official Meta references

- https://developers.facebook.com/docs/insights/overview/
- https://developers.facebook.com/docs/insights/get-started
- https://developers.facebook.com/docs/graph-api/reference/insights/
- https://developers.facebook.com/docs/graph-api/reference/shadow-ig-user/insights
- https://developers.facebook.com/docs/development/release/tech-providers/


## Account pagination and mock integration test notes

The sync endpoint processes a maximum of 100 connected accounts per invocation and uses a stable ascending account-ID order with an explicit offset. It fetches one extra row to determine whether a next page exists and returns `next_account_offset`; a trusted scheduler must continue from that value until it is null. Offsets are restricted to safe integers from 0 through 100,000. If another page would require an offset beyond that ceiling, the worker returns an explicit `account_pagination_limit` error instead of silently skipping the remaining accounts. This prevents the previous silent 100-account truncation while bounding each invocation's work.

The Node test suite uses a fake Graph API transport. It verifies the request host, token HMAC proof, multi-page normalization order, capped Retry-After behavior, and invalid-token error classification. These are mock tests, not evidence of live Meta credentials, account permissions, or real provider connectivity. No cron job or scheduler is installed or enabled.


## Scheduled sync coordinator (source only; not enabled)

The branch also contains `supabase/functions/meta-insights-scheduler/` and migration `009_meta_insights_sync_scheduler.sql`. This is a prepared, opt-in deployment path only:

- The migration creates one private cursor/lease row and a service-role-only atomic lease-claim RPC. It does **not** enable `pg_cron`/`pg_net`, create a Cron job, or invoke any Edge Function.
- The scheduler accepts POST only, verifies both the service-role bearer and `x-meta-insights-scheduler-secret` in constant time, and refuses to run until all required environment secrets exist.
- It claims a 3-minute lease to prevent overlapping scheduled runs. Each invocation processes one bounded page of 10 accounts, then stores the keyset cursor so the next scheduled invocation resumes after the last account ID. This deliberately limits each Edge Function invocation's work; the next Cron tick continues the remaining accounts. This avoids offset pagination skipping accounts when earlier accounts change status.
- Progress is saved after every page. If the scheduler crashes or times out, the lease expires and the next run resumes from the last persisted cursor. A failed worker request does not advance the cursor. Per-account provider failures are counted and surfaced while allowing the remaining accounts to progress.
- The worker supports `after_account_id` and a bounded `page_size`; cursor values must be UUIDs and batch sizes are restricted to 1–100.
- The scheduler uses the existing `META_INSIGHTS_SYNC_SECRET` internally when calling the sync worker and a separate `META_INSIGHTS_SCHEDULER_SECRET` for the Cron-to-scheduler boundary. Both remain server-side only.

### Required configuration before any activation

1. Deploy migration `009_meta_insights_sync_scheduler.sql` only after the existing analytics migrations have been reviewed and applied in the intended environment.
2. Deploy both `meta-insights-sync` and `meta-insights-scheduler` Edge Functions with JWT verification enabled.
3. Configure Edge Function secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `META_INSIGHTS_SYNC_SECRET`, `META_INSIGHTS_SCHEDULER_SECRET`, and the sync worker's existing `META_TOKEN_ENCRYPTION_KEY`, `META_APP_SECRET`, and `META_GRAPH_API_VERSION`.
4. Enable `pg_cron` and `pg_net` through the Supabase Dashboard Extensions page, and ensure Vault is available.
5. Store the project URL, service-role key, and scheduler secret in Vault. Never paste these values into source control, a browser bundle, or a chat message.

Example one-time Vault setup (replace placeholders in the SQL editor; do not commit real values):

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'promora_project_url');
select vault.create_secret('<service-role-key>', 'promora_service_role_key');
select vault.create_secret('<scheduler-secret>', 'promora_meta_insights_scheduler_secret');
```

Only after explicit operator approval, create the recurring job (example: every 5 minutes):

```sql
select cron.schedule(
  'promora-meta-insights-sync',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'promora_project_url')
      || '/functions/v1/meta-insights-scheduler',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'promora_service_role_key'),
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'promora_service_role_key'),
      'x-meta-insights-scheduler-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'promora_meta_insights_scheduler_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);
```

To stop it, use `select cron.unschedule('promora-meta-insights-sync');`. Review executions in `cron.job_run_details`. The schedule above is documentation only and has **not** been run. The migration, functions, secrets, and schedule have not been applied/configured/deployed in Staging or Production.

## Empty-page cursor contract follow-up (2026-12-11)

Source review found that the sync endpoint's empty-account fast path omitted next_account_cursor, while the scheduler requires that field to be present and explicitly null at end-of-data. The endpoint now uses a shared emptySyncPageResult helper that returns next_account_cursor: null, next_account_offset: null, failed_accounts: 0, and the normal range/count/failure fields. A regression test asserts the complete empty terminal response shape. This prevents an empty terminal page from being misclassified as a malformed worker response and leaving the scheduler to retry the same persisted cursor.

This is a source-branch change only. The analytics migration and Edge Functions remain undeployed, and live Meta credentials/provider behavior remain unverified.
