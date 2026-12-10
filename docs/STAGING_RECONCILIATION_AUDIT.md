# PROMORA Staging Migration Reconciliation Audit

**Date:** 2026-12-08  
**Target:** Supabase staging project `postora-ai-rls-test` (`nppeoxaamraysxxrgiak`)  
**Git source:** `arena/05371413-promora`  
**Scope:** Read-only comparison. No migration, function deployment, cron activation, or production change was performed.

## Executive summary

The staging project is active and healthy. Its database reports 44 applied migration records, while the inspected Git source branch contains only five SQL migration files (`001` through `005`). This is not a safe basis for replaying migrations: the repository migration history is not a reproducible representation of the staging migration ledger.

A concrete schema discrepancy confirms this is more than a naming difference: source migration `004_generation_jobs.sql` defines `public.generation_jobs`, but that table is absent from the inspected staging database. Staging instead contains `public.ai_generation_requests`, used by the current generation workflow. Do not apply source migration 004 to staging merely to make the table list match; first establish whether it is obsolete, superseded, or required by any supported runtime path.

## Git source inventory

The inspected source branch contains these files under `supabase/migrations/`:

- `001_initial_schema.sql`
- `002_security_hardening.sql`
- `003_admin_credits_media.sql`
- `004_generation_jobs.sql`
- `005_media_storage_tenant_isolation.sql`

The repository default branch `main` still contains only `README.md`. PR #1 remains open and targets `main`; its source branch is the working application source branch. PR #14 was merged into `arena/05371413-promora`, not into `main`.

## Staging migration ledger

The staging database reports these 44 applied migration records:

1. `001_initial_schema`
2. `002_security_hardening`
3. `rls_helper_isolation`
4. `profile_role_guard_private_helper`
5. `workspace_four_role_rbac`
6. `workspace_rbac_fk_indexes`
7. `workspace_membership_authority`
8. `atomic_ai_credit_consumption`
9. `invoker_scoped_ai_credit_rpc`
10. `ai_generation_requests_and_refunds`
11. `meta_oauth_sessions`
12. `atomic_meta_social_account_save`
13. `disconnect_meta_social_account`
14. `add_missing_foreign_key_indexes`
15. `explicit_deny_policies_backend_only_tables`
16. `recover_stale_ai_generation_requests`
17. `meta_oauth_selection_once`
18. `private_workspace_media_storage`
19. `media_content_validation`
20. `publishing_job_leases`
21. `publishing_approval_retry_guards`
22. `lease_guarded_publishing_transitions`
23. `provider_publish_metadata`
24. `publishing_scheduler_extensions`
25. `publishing_worker_vault_and_inactive_cron`
26. `terminal_ambiguous_publish_failure`
27. `admin_credit_feature_overrides`
28. `private_admin_entitlement_rpcs`
29. `user_entitlements_admin_lookup`
30. `user_unlimited_credit_consumption`
31. `user_entitlement_read_grant`
32. `individual_user_credit_ledger`
33. `admin_user_credit_summary`
34. `isolate_workspace_credit_balances`
35. `isolate_workspace_credit_summary`
36. `private_user_credit_ledger_rows`
37. `index_entitlement_and_credit_user_foreign_keys`
38. `unlimited_credit_generation_refund_noop`
39. `serialize_user_credit_adjustments`
40. `deny_client_media_inspection_access`
41. `ai_agent_task_persistence`
42. `ai_agent_actor_rls`
43. `ai_agent_actor_update_lockdown`
44. `media_storage_tenant_isolation`

The timestamped migration ledger is evidence of what was applied to this staging database, not a substitute for the SQL source of each migration.

## Confirmed database observations

- 21 public tables; all 21 have Row Level Security enabled.
- 54 policies were reported in the public schema.
- Private Storage bucket: `workspace-media`.
- `public.ai_generation_requests` exists.
- `public.generation_jobs` does not exist.
- `public.media_assets_storage_key_workspace_prefix` exists and is `NOT VALID` (`convalidated = false`). PostgreSQL still enforces this check for new or updated rows; historical rows have not been validated against it.
- `media_asset_inspections`, `meta_oauth_sessions`, and `social_token_vault` have explicit deny policies for browser roles (`anon`, `authenticated`).
- `pg_net` version `0.20.4` is installed in the `public` schema. It was not moved or altered.
- One publishing cron job exists with schedule `* * * * *`, but it is inactive (`active = false`).

## Safety decisions

1. Do not replay the 44 staging migrations.
2. Do not apply `004_generation_jobs.sql` until its relationship to the current `ai_generation_requests` design is resolved.
3. Do not mark the media storage constraint validated until existing storage keys have been audited and any legacy paths remediated.
4. Do not move or recreate `pg_net` without a supported migration plan.
5. Keep the publishing cron inactive until Meta credentials, test accounts, approval enforcement, and end-to-end idempotency tests are verified.
6. Do not deploy or replace Edge Functions based solely on version numbers; compare source content and required environment configuration first.
7. Keep `main`, Production, payment configuration, and live publishing unchanged.

## Required next reconciliation work

- Recover/commit the SQL source for the 41 staging-only migration records, or produce a reviewed consolidated baseline that exactly describes the current schema and policies.
- Decide whether migration 004 is obsolete/superseded; if obsolete, remove it only through a reviewed source change and document the replacement model.
- Compare all table definitions, indexes, constraints, functions, triggers, grants, RLS policies, Storage policies, and cron configuration between source and staging.
- Add a clean-database bootstrap test using the canonical migration set. The test must create a disposable database and must not target the hosted staging project.
- Keep this audit as documentation only until the reconciliation is complete.

## Edge Function source/deployment reconciliation

The inspected Git source branch contains these function directories:

- `ai-image-edit`
- `ai-render`
- `ai-stt-transcribe`
- `ai-video-generate`

The connected staging project reports eight active deployed functions:

| Staging function | Version | Present in inspected Git function tree |
|---|---:|---|
| `media-storage` | 2 | No |
| `ai-image-generate` | 3 | No (source has `ai-image-edit`, a different slug) |
| `workspace-invite` | 4 | No |
| `publishing-worker` | 3 | No |
| `ai-agent` | 5 | No |
| `ai-video-generate` | 7 | Yes |
| `meta-oauth` | 9 | No |
| `ai-generate` | 5 | No |

This is a material source/deployment drift. Do not deploy the four checked-in function directories over staging as a bulk operation, and do not infer that a deployed function is safely reproducible from the current Git branch. Recover the exact source for each deployed function (including shared modules) and decide which generation/image/STT/render architecture is canonical before changing deployments.

### Runtime environment-variable names observed in deployed code

The following names were extracted from the deployed Edge Function source, not from Secret values:

- `meta-oauth`: `META_APP_ID`, `META_APP_SECRET`, `META_FRONTEND_RETURN_URL`, `META_GRAPH_API_VERSION`, `META_REDIRECT_URI`, `META_TOKEN_ENCRYPTION_KEY`, `PROMORA_ALLOWED_ORIGINS`, and Supabase runtime keys.
- `publishing-worker`: `META_GRAPH_API_VERSION`, `META_TOKEN_ENCRYPTION_KEY`, `PROMORA_ALLOWED_ORIGINS`, and Supabase runtime keys.
- `ai-video-generate`: `GEMINI_API_KEY`, `GEMINI_VIDEO_MODEL`, `PROMORA_ALLOWED_ORIGINS`, and Supabase runtime keys.
- `ai-image-generate`: `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL`, `PROMORA_ALLOWED_ORIGINS`, and Supabase runtime keys.
- `ai-agent`: `GEMINI_API_KEY`, `GEMINI_AGENT_MODEL`, `GEMINI_MODEL`, `PROMORA_ALLOWED_ORIGINS`, and Supabase runtime keys.
- `ai-generate`: `GEMINI_API_KEY`, `GEMINI_MODEL`, `PROMORA_ALLOWED_ORIGINS`, and Supabase runtime keys.
- `media-storage`: `PROMORA_ALLOWED_ORIGINS` and Supabase runtime keys.
- `workspace-invite`: `PROMORA_ALLOWED_ORIGINS`, `PROMORA_INVITE_REDIRECT_URL`, and Supabase runtime keys.

The current source `.env.example` and `docs/PROVIDER_AND_META_SETUP.md` describe a different provider naming/slug scheme (for example `VIDEO_PROVIDER_BASE_URL`, `IMAGE_PROVIDER_BASE_URL`, `STT_PROVIDER_BASE_URL`, `RENDER_SERVICE_URL`, `ai-image-edit`, `ai-stt-transcribe`, and `ai-render`). The staging deployed code instead references Gemini key/model variables for text, image, video, and agent generation. This must be reconciled in source documentation and function code before any secrets are configured or a provider test is claimed.

Secret values were not queried. Presence/absence of any listed secret remains unverified.

## Verification boundary

This report records read-only observations available through the connected GitHub and Supabase integrations. It does not claim that live Gemini generation, STT, image editing, Meta OAuth, or social publishing has passed. Secret values were not read or disclosed.


## Follow-up addendum — 2026-12-10

This addendum updates the 2026-12-08 read-only inventory after the notification-isolation work.

### Updated Staging migration ledger

Staging now reports **47 applied migration records**. Three records were added after the original 44-record snapshot:

45. `ai_agent_failed_task_state`
46. `notifications_recipient_isolation`
47. `notifications_private_membership_helper`

The two notification migrations are now present in the dedicated draft PR branch `fix/notification-recipient-guard` and were applied to Staging. The current `feature/workspace-context-foundation` branch still has six migration files; the notification PR branch has seven.

### Historical source-branch search

A name-level search across five relevant historical/source branches found **45 of the 47 Staging migration names** in at least one branch directory:

- `feature/admin-unlimited-entitlements` — 36 migration files
- `feature/ai-agent-video-completion-v2` — 40 migration files
- `feature/analytics-data-foundation` — 9 migration files
- `feature/preview-auth-browser-smoke` — 24 migration files
- `fix/notification-recipient-guard` — 7 migration files

The two Staging migration names not found in those inspected branch directories are:

- `publishing_scheduler_extensions`
- `publishing_worker_vault_and_inactive_cron`

This is **filename/name-level coverage only**. It does not prove that a matching file is byte-for-byte or semantically identical to the SQL that was applied. Several branches contain different generations of the migration chain, so they must not be concatenated or replayed without dependency and schema review.

### Notification isolation verification

The two notification migrations were applied to Staging and the resulting catalog state was rechecked:

- Notifications RLS remains enabled.
- SELECT, UPDATE, and DELETE policies restrict access to the recipient's own inbox and current workspace membership.
- The recipient-validation trigger is installed.
- The private recipient-membership helper is not executable by the `authenticated` role.

A transaction-scoped integration check created temporary owner/member/outsider fixtures, then asserted that the owner sees only their own inbox, can notify a same-workspace member, cannot target a foreign recipient or update/delete the member's inbox, a member can read/update their own notifications but cannot forge one, and an outsider sees none. The transaction was rolled back; a follow-up query confirmed **zero fixture users, workspaces, or notifications remain**.

### Updated reconciliation decision

Do not replay the 47 applied migrations. Recover the two missing SQL sources, inspect the exact content and dependencies for the 45 name-matched migrations, and establish one canonical clean-database bootstrap chain before any new environment is provisioned. Keep this report documentation-only until that work is complete. Production, `main`, live publishing, and payment configuration remain unchanged.



### Publishing migration objects observed during source recovery

A read-only catalog inspection of Staging found the following objects relevant to the two missing publishing migration sources:

- `pg_cron` 1.6.4 is installed in `pg_catalog`; `pg_net` 0.20.4 is installed in `public`.
- Cron job `promora-publishing-worker` exists on `* * * * *` and remains **inactive**.
- Its command posts to the Staging `publishing-worker` Edge Function and reads the `publishing_worker_secret` value from `vault.decrypted_secrets`. Only the secret name/reference was inspected; no secret value was queried.
- `public.get_publishing_worker_secret()` is SECURITY DEFINER with an empty search path, checks that the JWT role is `service_role`, reads the named Vault secret, and rejects a missing/short secret. Execute permission remains restricted to `service_role`.
- The publishing RPCs `claim_due_publishing_jobs`, `complete_publishing_job`, and `fail_publishing_job` are present.

These catalog objects are useful recovery evidence for `publishing_scheduler_extensions` and `publishing_worker_vault_and_inactive_cron`, but they do not reproduce the original migration SQL or establish the intended extension relocation/grant sequence. Keep the cron inactive and do not move `pg_net` until the exact dependency and deployment plan is reviewed.


### Publishing scheduler and worker — deeper catalog recovery (2026-12-10)

A second, read-only inspection recovered additional database and runtime details. This is **current catalog evidence**, not a reconstruction of the original applied migration text.

#### Extension and scheduler state

- `pg_cron` is installed at version `1.6.4` in `pg_catalog`.
- `pg_net` is installed at version `0.20.4` with its extension schema recorded as `public`; its implementation objects are under schema `net` (including `net.http_request_queue`, `net._http_response`, and extension-owned functions/types).
- The `pg_net` extension owns multiple catalog objects. No relocation or extension reinstall was attempted; the Security Advisor warning must not be “fixed” by moving the extension without a supported dependency-aware procedure.
- Cron job `promora-publishing-worker` (job id 1) runs on the one-minute schedule `* * * * *`, but `active = false`. Its command invokes the Staging `publishing-worker` Edge Function and obtains the header secret from `vault.decrypted_secrets` by the name `publishing_worker_secret`.
- One matching Vault secret record exists. Only its name/presence was checked; decrypted or encrypted secret values were not queried.
- The cron job remains inactive. No post was triggered.

#### Publishing job table and policy state

`public.publishing_jobs` currently has 17 columns, including workspace/content/account references, queue status, attempt count, run time, lease token/expiry, idempotency key, start/completion timestamps, provider post ID/permalink, and published timestamp. The current indexes include due-job and expired-lease partial indexes, a unique idempotency key, and a unique provider-post identity per social account.

RLS is enabled. Current policies:
- workspace members other than Clients can read jobs;
- workspace admins can insert, update, and delete jobs;
- policies use the private workspace membership/admin helpers.

#### Current privileged RPC definitions and grants

The following current definitions were inspected with `pg_get_functiondef`; all are `SECURITY DEFINER`, pin `search_path` to the empty string, and explicitly reject requests unless `request.jwt.claim.role` is `service_role`. ACL inspection shows EXECUTE for `postgres` and `service_role`; no browser-role execute grant was found.

- `claim_due_publishing_jobs(p_limit, p_lease_seconds)` atomically claims due queued or expired-running jobs using `FOR UPDATE SKIP LOCKED`, checks same-workspace content/account relationships, requires a connected social account, enforces scheduled content and latest approval when either content or account requires approval, limits the batch and lease duration, and terminally fails expired leases at the attempt cap.
- `complete_publishing_job(...)` requires the current unexpired lease token, validates the provider post ID and optional Facebook/Instagram permalink, records provider identity and publish timestamps, and transitions the matching content item to published.
- `fail_publishing_job(...)` sanitizes provider error codes, allows bounded retry only for selected transient/rate-limit classes, clears lease state, and marks content failed on terminal failure.
- `get_publishing_worker_secret()` reads only the Vault secret named `publishing_worker_secret`, rejects missing/short values, and is service-role-only.

#### Deployed worker source recovery

The connected Staging project currently reports `publishing-worker` as **ACTIVE, version 3**, with `verify_jwt = false`. The deployed source was retrieved for review (not redeployed). It independently validates a dedicated `x-publishing-worker-secret` using a constant-time comparison, uses the service-role client, claims jobs through the restricted RPC, rechecks workspace/content/account/approval state, loads encrypted Meta tokens server-side, validates private media and inspection state, and invokes lease-guarded completion/failure RPCs. The current code supports Facebook text/image/video and Instagram image/Reels paths, subject to Meta configuration and provider-side permissions.

This supersedes the older historical statements in this report that the worker was absent from the inspected source/deployment snapshot. It does **not** certify live Meta publishing: no connected account/provider round trip was performed, and the Cron remains inactive.

#### Recovery decision

The live catalog now supplies enough evidence to document the behavior and dependency surface of both missing migrations, but **not enough to claim exact source recovery**. In particular, the exact extension creation/schema/grant sequence and the exact original Vault/cron DDL are still not available as source files. Do not fabricate replacement files under the original migration names or replay any SQL against Staging.

The next safe engineering step is to prepare a separately named, explicitly marked **reconstructed baseline candidate** from reviewed catalog state, compare every object against the full current source chain, and validate it on a disposable clean database. Preserve the original missing migration names as unresolved provenance gaps until exact SQL is recovered or a formally reviewed baseline supersedes them. No Staging DDL, cron activation, Edge Function deployment, Production deployment, PR merge, or payment change was performed in this follow-up.


#### Extension relocation and execution-history confirmation

A follow-up catalog check confirmed `pg_net.extrelocatable = false` (and `pg_cron.extrelocatable = false`). Therefore, moving `pg_net` with `ALTER EXTENSION ... SET SCHEMA` is not supported by this installed extension build; do not attempt a relocation workaround. The `cron.job_run_details` query for job id 1 returned no execution records. Together with `active = false`, this confirms that the Staging publishing schedule has not recorded a Cron execution in the available job history. This does not rule out manual invocation of the Edge Function, which was not tested.


### Canonical baseline readiness checkpoint (2026-12-11)

#### Applied migration ledger

A fresh Supabase migration-ledger read confirms 47 applied versions in Staging, from `20261206200458` through `20261210084843`. The two unresolved source-provenance entries remain exactly:

- `20261207191859_publishing_scheduler_extensions`
- `20261207191919_publishing_worker_vault_and_inactive_cron`

The current Staging project has no Supabase development branches. A clean-bootstrap test therefore has not been run. Creating a disposable Supabase branch can incur hourly compute charges; no branch was created and no cost was accepted. A future isolated bootstrap must be done only after the canonical candidate has been assembled and its branch cost/organization are explicitly approved.

#### CI validation of this audit revision

GitHub Actions **Audit Security and Build run #294** for audit commit `b8a53c7d9f8164f61dcd8aa47ce985d8f37e49bb` completed with conclusion **SUCCESS**. The workflow completed locked dependency installation, dependency advisory reporting, authentication tests, media editor tests, PostgreSQL security/RLS tests, Edge Function pure-module tests, FFmpeg renderer syntax validation, and TypeScript plus production build.

This validates the repository's configured CI checks for the documentation revision; it is **not** a clean-database migration bootstrap, live Meta publishing test, or proof that the two missing migration source files have been recovered. Those remain explicit follow-up gates.

### Publishing migration source-lineage recovery (2026-12-11 follow-up)

A further read-only GitHub history inspection recovered four historical publishing migration files from the feature/admin-unlimited-entitlements branch (also present in related historical feature branches):

- 20261207190000_publishing_job_leases.sql
- 20261207200000_publishing_approval_retry_guards.sql
- 20261207210000_lease_guarded_publishing_transitions.sql
- 20261207220000_provider_publish_metadata.sql

The source contents establish this historical progression:

1. The lease migration adds lease/idempotency/timing fields and an atomic claim_due_publishing_jobs function using FOR UPDATE SKIP LOCKED, workspace-consistent content/account joins, service-role gating, and bounded claim/lease parameters.
2. The approval/retry migration replaces the claim function with attempt-cap handling, scheduled-content and connected-account checks, workspace-matched media validation, and latest-review approval enforcement.
3. The transition migration adds service-role-only, lease-token- and expiry-guarded completion/failure RPCs, allowlisted error categories, and bounded retry delays.
4. The provider metadata migration adds provider post ID/permalink/publication timestamp fields and a uniqueness constraint, then replaces the completion RPC to validate and persist provider identity.

These four files are historical source evidence for the publishing queue and RPC lifecycle. They are NOT the two missing Staging migration sources. In particular, they do not reproduce the exact extension installation/schema/grant sequence or the original Vault secret plus inactive Cron DDL. The historical files also contain explicit Preview-only / pre-rollout comments, so their presence in a feature branch must not be interpreted as proof that the same SQL was applied to hosted Staging.

The deployed Staging catalog and worker review remain the authoritative evidence for current runtime behavior. Keep the two missing migration versions as provenance gaps; do not rename these four files, fabricate replacement files under the missing versions, or replay them against Staging. This source-lineage recovery was read-only and made no database, Cron, Edge Function, Production, or payment changes.
