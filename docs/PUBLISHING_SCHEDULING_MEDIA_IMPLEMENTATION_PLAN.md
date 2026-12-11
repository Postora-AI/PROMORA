# PROMORA Publishing, Scheduling & Media — Implementation Plan

> Status: design and staging-inventory note, 7 December 2026. This document is not evidence that publishing is implemented or enabled.

## Verified staging baseline

The isolated Supabase staging project currently has these relevant tables:

- `content_items`: workspace-scoped content, platform, type, status, scheduled timestamp, publishing mode, and optional `media_asset_id`.
- `publishing_jobs`: workspace, content, social-account references, status, error detail, attempt count, and `run_at`.
- `social_accounts`: workspace, provider account identifiers, status, publishing mode, and token reference.
- `social_token_vault`: encrypted provider token rows; browser roles are denied access by RLS.

The current RLS policies allow workspace members (excluding Client) to read publishing jobs and allow workspace admins to insert/update/delete them. Social-account management is likewise restricted to workspace admins. The token vault denies `anon` and `authenticated`.

The staging storage catalog returned no configured Storage buckets. The only relevant installed extension found was `supabase_vault`; `pg_cron`, `pg_net`, and `pgmq` were not present. No publishing worker or scheduler is deployed.

## Required execution design

1. **Schedule through a trusted server boundary.** A user may create or reschedule a job only after server-side authentication, workspace membership/role validation, content ownership validation, and a connected-account check. Never accept a token, workspace ID, or provider account ID as authority by itself.
2. **Approval is a hard gate.** A job for an approval-required account/content item must remain blocked until a workspace-authorized approver transitions the content to an approved state. The worker must re-check approval immediately before claiming and before publishing.
3. **Claim jobs atomically.** Implement a narrowly scoped `SECURITY DEFINER` claim RPC with a pinned empty `search_path`, fixed return columns, explicit service-role-only EXECUTE grants, and a single transaction using `FOR UPDATE SKIP LOCKED`. Claim only due queued jobs; set a lease token/expiry and increment attempts atomically. Never select rows in the Edge Function and update them in a second request.
4. **Use leases and idempotency.** Add a unique provider idempotency key per publishing job/account target, a lease expiry, `started_at`, `completed_at`, `next_attempt_at`, and bounded attempt count. A stale lease can be recovered safely. A retry must not create duplicate provider posts when the provider supports idempotency or when a prior publish result can be reconciled.
5. **Resolve secrets only server-side.** Worker reads the encrypted token from the vault through a restricted service-side path and decrypts it using the configured encryption key. Never return token material to the browser, logs, job error text, or analytics.
6. **Validate provider and content constraints.** Confirm the social account is active, matches the target platform, belongs to the same workspace, and has the required scopes. Validate media type, size, dimensions/duration, caption limits, and provider-specific publishing requirements before making a provider call.
7. **Bound network operations.** Apply provider request timeouts, bounded retries with exponential backoff and jitter, rate-limit handling, and a terminal failure state. Persist sanitized error codes, not raw provider responses or credentials.
8. **Reconcile ambiguous outcomes.** If a request times out after the provider may have accepted it, mark the job for reconciliation rather than blindly retrying. Store the provider post ID and publish timestamp only after a verified provider response.
9. **Schedule without a public trigger.** Prefer a trusted scheduled invocation (for example, Supabase Cron invoking a private Edge Function with a server-held secret) after the project owner explicitly enables the required extension/configuration. The worker endpoint must reject browser-originated requests and authenticate every invocation.
10. **Media lifecycle.** Create a private workspace-scoped Storage bucket with strict object path and MIME/size policies. Upload via short-lived signed URLs issued only after membership checks. Verify actual file metadata server-side; use random object keys; bind each media row to workspace and uploader; prevent cross-workspace object reads; clean up abandoned uploads and deleted content assets. Only pass a provider-fetchable URL or upload stream to Meta when the provider workflow requires it.

## Minimum migration and test gates before enabling

- Add lease/claim/idempotency/reconciliation columns and constraints; keep the existing RLS model and grant worker RPC execution only to the service role.
- Add explicit state-transition constraints/tests: queued → processing → published/failed/retry-wait; approval-required jobs cannot be claimed before approval; cancelled/disconnected accounts cannot publish.
- Add concurrency tests proving one job is claimed by at most one worker, stale leases recover, and duplicate invocations do not duplicate posts.
- Add two-workspace negative tests for jobs, content, media metadata, and Storage objects in both directions.
- Add provider contract tests for Facebook Page text/photo/video and Instagram media-container processing/publish status; mock tests are not a substitute for a real test Page/Professional account.
- Add media tests for MIME spoofing, oversized files, path traversal, cross-tenant access, expired signed URLs, and cleanup.
- Verify scheduling across time zones and daylight-saving transitions; store timestamps as UTC `timestamptz`.
- Keep all new execution disabled until live Meta credentials, a dedicated test Page/Instagram account, a private Storage bucket, and a scheduler invocation are configured and verified.

## Release boundary

Do not claim auto-publishing, scheduled delivery, durable media upload, or analytics ingestion is available until the worker, storage path, and provider round-trip pass the live staging tests. Do not deploy these changes to Production or merge to `main` as part of this preparation.