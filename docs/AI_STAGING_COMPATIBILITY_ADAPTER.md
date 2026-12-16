# PROMORA AI Staging Compatibility Adapter

**Status: implementation in a feature branch; not a hosted migration approval.**

## Verified Staging contract

A read-only catalog inspection of the connected test project on 17 Dec 2026 confirmed the following AI backend contract. No schema, data, Storage bucket, function, secret, or migration was changed during this inspection.

| Area | Hosted Staging contract |
|---|---|
| Feature access | public.workspace_entitlements.feature_overrides (jsonb) and public.user_entitlements; no public.feature_entitlements |
| Credit ledger | public.ai_credit_transactions has request_id, subject_user_id, usage_amount, and reverses_transaction_id; it has no kind or idempotency_key |
| Debit RPC | public.consume_workspace_ai_credits(uuid, integer, uuid, text) returns TABLE(transaction_id uuid, balance_after integer) |
| Refund RPC | public.refund_workspace_ai_credits(uuid, text) returns TABLE(transaction_id uuid, balance_after integer) |
| Stale recovery | Only public.recover_stale_ai_generation_request(uuid, uuid) is present; it returns TABLE(recovered boolean, outcome text) and checks the five-minute stale threshold under a row lock. The repository bulk RPC recover_stale_ai_generation_requests(uuid) is absent. |
| Request ledger | public.ai_generation_requests already exists with actor, request, status, result and debit-link fields. prompt_hash is constrained to exactly 64 lowercase hex characters. |
| Agent tasks | public.ai_tasks already has actor_id, plan, error_code, updated_at, and completed_at. |
| Media | public.media_assets and public.media_asset_inspections exist; inspections also have updated_at. |
| Storage | The only observed bucket is private workspace-media; no legacy media bucket was present. |

The Staging debit/refund RPCs use the same argument and result contract consumed by the current Agent/Image/Video Edge Functions. The credit ledger implementation itself is different: it uses request IDs and subject-user balances rather than the repository foundation's kind/idempotency_key columns. Do not add those columns merely to make the repository migration compile.

## Adapter implemented in this branch

The shared workspace feature entitlement module now handles both known schema families:

1. It uses feature_entitlements.enabled / limit_value when that relation exists.
2. It falls back to workspace_entitlements.feature_overrides[feature] === true only when PostgREST/PostgreSQL reports that feature_entitlements is missing.
3. Missing rows, false/malformed overrides, permission failures, and unexpected errors remain disabled or fail closed.
4. It does not infer access from workspaces.plan, mint credits, or read/write user-level entitlement overrides.

The same module now handles stale-request recovery:

1. Prefer the repository bulk recovery RPC when available.
2. Fall back only when that RPC is missing.
3. On the Staging lineage, select pending requests older than five minutes and call the existing singular recovery RPC one by one. The database function rechecks age and status under row lock and owns any refund operation.
4. Unexpected query/RPC errors fail closed. The adapter does not write directly to the credit ledger.

The Agent, Image and Video Edge Functions use this adapter. No provider call is enabled by this change; existing feature/master kill switches remain required.

## Disposable contract fixture

- tests/fixtures/staging-ai-schema-contract.sql is a sanitized, no-production-data PGlite fixture based on the observed table columns and RPC signatures.
- tests/functions/staging-ai-contract.test.mjs verifies the ledger column differences, entitlement relation, request fields, and RPC return contracts.
- tests/functions/functions.test.mjs covers the adapter's fallback and fail-closed behavior with deterministic client mocks.
- The fixture is deliberately **not** described as a full clone. It does not reproduce all Staging RLS policies, grants, triggers, complete function bodies, Storage policies, or Edge Function runtime behavior.

## Migration safety — still blocked

The existing 20261213190000_ai_backend_foundation_compatibility.sql remains tied to the repository's 001–007 foundation. It references ledger fields and helper functions absent from Staging, and it attempts to replace the Staging stale-recovery function with a different return type. PostgreSQL does not permit changing a function return type through CREATE OR REPLACE.

**Do not apply that migration to Hosted Staging.** The runtime adapter does not make the migration compatible and is not permission to deploy it. A separate migration decision is still required: either prove that Staging already satisfies every required runtime contract and deliberately skip incompatible foundation DDL, or design a Staging-specific migration that preserves the existing ledger/RPC lineage. That decision must be tested against a disposable, sanitized snapshot including policies, grants and real function bodies before any hosted change.

No Supabase development branch was created because it may incur hourly cost and the $0-only constraint remains in force. No hosted Staging or Production writes, provider calls, secret changes, payment changes, or main changes were made.
