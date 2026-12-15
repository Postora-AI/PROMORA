# PROMORA Publishing Worker — implementation contract

Status: source implementation exists; Staging has an ACTIVE `publishing-worker` (v5, `verify_jwt=false`) and an ACTIVE `media-storage` (v5, `verify_jwt=true`). The checked-in PR #49 worker lease correction is not deployed. The scheduled Cron remains inactive, and no live post has been verified or published in this audit.

## Verified staging schema constraints
- `publishing_jobs` has queued/running/succeeded/failed states, attempt count, run_at and workspace/content/account foreign keys.
- `content_items.status` includes draft, pending_approval, scheduled, publishing, published and failed.
- `content_reviews.decision` is approved or changes_requested.
- Meta OAuth saves connected accounts with `publishing_mode='approval_required'`.
- Tokens are stored in `social_token_vault.encrypted_token`; browser roles must never read this table.
- Staging has a private `workspace-media` bucket (50 MiB limit). At the latest read-only inspection, `media_assets`, `media_asset_inspections`, `publishing_jobs`, and scheduled content counts were all zero; no hosted upload/validation/publishing fixture has been exercised.

## Worker execution contract
1. Run only from a private scheduled/cron invocation protected by a dedicated worker secret or platform service identity. Never expose a public unauthenticated publish endpoint.
2. Claim batches only through `claim_due_publishing_jobs` using service_role. Treat returned rows as leases, not permission to publish indefinitely.
3. Immediately before provider calls, re-read job, content, account, latest review and workspace relationships. Require status scheduled/running, same workspace, connected account, and latest review approved whenever content OR account requires approval.
4. Resolve the token only server-side from the vault, verify token encryption key/configuration, expiry and required provider scopes. Never return tokens or provider error bodies to clients/logs.
5. Validate media key belongs to the same workspace; use private object storage and short-lived signed URLs only where provider upload requires a URL.
6. Every success/failure/heartbeat update must match both job id and current lease_token. A stale worker must not overwrite a newer lease.
7. Enforce a hard attempt cap. Provider timeout after request submission is ambiguous: reconcile provider state before retrying; do not blindly duplicate posts.
8. Sanitize error codes, use bounded exponential backoff for retryable errors, and move permanent/over-limit failures to failed with completed_at.
9. Update content_items status only after lease-guarded state transition; record provider post id and publication timestamp in a separately reviewed schema change before enabling production.

## Provider boundary
The current verified OAuth backend supports Facebook Pages and Instagram candidate connection, but publishing endpoint/media flow has not been verified against Meta. Do not infer that OAuth success means publish permission or successful publication. Confirm scopes, App Review status, account type, media format, rate limits and provider response semantics with a dedicated test Page/Instagram account.

## Release gates
- SQL migration applied to isolated staging only after review.
- Two concurrent claimers prove no duplicate claim; expired lease and attempt-cap tests pass.
- Negative approval tests: no review, changes_requested latest, older approved followed by newer changes_requested, and cross-workspace media/account/content.
- Lease-token stale completion test passes.
- Provider contract tests cover success, permanent error, retryable error, timeout/ambiguous outcome and reconciliation.
- No real posting until Meta credentials and dedicated test account are configured and the end-to-end test is explicitly approved.


## Lease safety correction — 15 December 2026

- The worker claims at most one job per invocation (`p_limit = 1`) instead of reserving a five-job batch and processing later jobs after their leases have aged.
- The claim lease is set to the database-supported maximum of 600 seconds. This is a conservative recovery window and exceeds the configured Supabase Edge Function execution window; if a worker exits unexpectedly, another invocation may reclaim the job only after the lease expires.
- Throughput is intentionally limited to one job per invocation until a separately tested heartbeat/concurrency design is introduced. Do not increase the batch size without lease renewal or equivalent proof.
- This source change does not apply the migration, activate Cron, deploy the worker, or authorize live provider publishing.


## Current hosted verification boundary — 15 December 2026

- Staging `publishing-worker`: ACTIVE v5, `verify_jwt=false`; deployed source still claims up to five jobs with a 180-second lease. PR #49's single-job/600-second source correction has passed its configured GitHub Actions checks but has not been deployed.
- Staging `media-storage`: ACTIVE v5, `verify_jwt=true`; its deployed origin-allowlist behavior differs from the checked-in source and must be reconciled before a replacement deployment.
- Staging Cron `promora-publishing-worker`: every minute but inactive; zero recorded executions. Its two exact migration source files remain unresolved.
- The private `workspace-media` bucket exists, but no hosted media or publishing fixture rows were present during the inspection.
- GitHub CI success is not proof of hosted Supabase integration, Meta OAuth/token validity, media fetch, or successful provider publishing.
- Cloudflare build diagnostics found a missing Wrangler `previews` configuration block in one build and an invalid Build API token owned by a former organization member in another. These deployment settings were not changed.

Do not deploy, activate Cron, or publish until the source/deployment differences and the isolated provider test gates above are resolved.

## Provider response ambiguity guard

- A Meta POST that returns HTTP 2xx without a valid provider object ID is treated as `provider_timeout_ambiguous`, not a permanent failure. The provider may have accepted the request even when its response body is missing or malformed; the job is terminal until a reviewed reconciliation path exists, and it is never blindly retried.
- Explicit Meta OAuth error code 190 from either POST or GET operations marks the connection expired; the worker does not refresh tokens automatically.


- Instagram Reels container polling is fail-closed: once a container has been created, a transient status lookup failure or polling-window exhaustion becomes `provider_timeout_ambiguous`, not retryable `provider_temporary`. This prevents a whole-job retry from creating another container without reconciliation. Explicit token-expiry errors still mark the account expired.
