# PROMORA Publishing Worker — implementation contract

Status: design/contract only; no publishing worker is deployed and no live post has been published.

## Verified staging schema constraints
- `publishing_jobs` has queued/running/succeeded/failed states, attempt count, run_at and workspace/content/account foreign keys.
- `content_items.status` includes draft, pending_approval, scheduled, publishing, published and failed.
- `content_reviews.decision` is approved or changes_requested.
- Meta OAuth saves connected accounts with `publishing_mode='approval_required'`.
- Tokens are stored in `social_token_vault.encrypted_token`; browser roles must never read this table.
- The staging project has no Storage buckets and currently contains no fixture rows.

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
