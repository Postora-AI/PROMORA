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

- Recover/commit the SQL source for the 39 staging-only migration records, or produce a reviewed consolidated baseline that exactly describes the current schema and policies.
- Decide whether migration 004 is obsolete/superseded; if obsolete, remove it only through a reviewed source change and document the replacement model.
- Compare all table definitions, indexes, constraints, functions, triggers, grants, RLS policies, Storage policies, and cron configuration between source and staging.
- Add a clean-database bootstrap test using the canonical migration set. The test must create a disposable database and must not target the hosted staging project.
- Keep this audit as documentation only until the reconciliation is complete.

## Verification boundary

This report records read-only observations available through the connected GitHub and Supabase integrations. It does not claim that live Gemini generation, STT, image editing, Meta OAuth, or social publishing has passed. Secret values were not read or disclosed.
