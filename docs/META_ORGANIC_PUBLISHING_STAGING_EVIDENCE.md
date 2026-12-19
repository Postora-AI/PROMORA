# Meta organic publishing — staging evidence and release gates

Date: 2026-12-19

This note records a read-only reconciliation of the existing Meta integration and the stacked PR #49 → PR #6 dependency. It does not change Meta configuration, secrets, database state, Edge Functions, scheduler state, or Production.

## Current source implementation

- PR #49 contains the server-side Facebook Page OAuth flow and Instagram Unified Login flow.
- OAuth state is hashed, expires, and is consumed once. Candidate tokens are encrypted server-side; the browser receives candidate metadata and an opaque session identifier, not provider tokens.
- Account selection is one-time and uses the existing encrypted token vault save RPC.
- The publishing worker source in PR #49 supports Facebook feed/photo/video publishing and Instagram image/Reels publishing, with private media validation, lease-guarded transitions, bounded safe retries, and terminal handling for ambiguous provider outcomes.
- Token expiry is fail-closed and the Accounts UI offers reconnection. Token refresh is not implemented.
- PR #49 is stacked on PR #6 and must not be merged independently of that dependency.

## Read-only Staging evidence

Project: `postora-ai-rls-test` (`nppeoxaamraysxxrgiak`), status `ACTIVE_HEALTHY`.

- `meta-oauth`: ACTIVE, deployed version 12.
- `publishing-worker`: ACTIVE, deployed version 5. Its deployed source still uses `MAX_JOBS = 5` and `LEASE_SECONDS = 180`; the PR #49 source uses one job and a 600-second lease. This is deployment/source drift, not a verified rollout.
- `social_accounts`: 0 rows.
- `content_items`: 0 rows.
- `publishing_jobs`: 0 rows.
- `promora-publishing-worker`: one-minute Cron row exists but `active = false`; recorded run count is 0.
- Staging migration history contains `publishing_scheduler_extensions` (20261207191859) and `publishing_worker_vault_and_inactive_cron` (20261207191919). Their exact SQL source files are not present in the PR #6 changed-file list or PR #49 changed-file list. Do not recreate or replay them without recovering their exact provenance.
- Secret values were not read. Existing Meta configuration and Vault values were not changed.

## Release gates — not yet proven

1. Live Facebook OAuth and Page selection with an authorised Meta test user.
2. Live Instagram Unified Login and assigned Professional account selection.
3. Real organic test publishing for Facebook text/photo/video and Instagram image/Reel, with provider post ID/permalink persisted.
4. Hosted upload → validation → schedule → worker claim → provider publish → status reconciliation.
5. Scheduler activation and execution after confirming the deployed worker version, Cron command/secret reference, and a safe test queue.

No real Meta account is connected in this Staging project, and no test content or publishing job exists. A public test post must not be created without an explicitly designated test account and approved test content. The scheduler remains inactive to prevent unattended publication.

## Safety boundaries

- Organic publishing only. No Ads, ad-account access, or unrelated permissions.
- No tokens, App Secret, service-role key, or Vault values in browser output, logs, PR text, or chat.
- Do not activate the Cron job until the migration provenance and deployed worker/source parity are resolved and the user approves the live test.
- No Production, main, Stripe, or existing Meta configuration changes.
