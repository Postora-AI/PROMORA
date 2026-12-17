# PROMORA AI Staging Compatibility Adapter

**Status: implementation on a feature branch; not a hosted migration approval.**

## Verified Staging contract

A read-only catalog inspection of the connected test project on 17 Dec 2026 confirmed:

| Area | Hosted Staging contract |
|---|---|
| Feature access | public.workspace_entitlements.feature_overrides and public.user_entitlements; no public.feature_entitlements |
| Credit ledger | public.ai_credit_transactions has request_id, subject_user_id, usage_amount and reverses_transaction_id; no kind or idempotency_key |
| Debit RPC | public.consume_workspace_ai_credits(uuid, integer, uuid, text) returns TABLE(transaction_id uuid, balance_after integer) |
| Refund RPC | public.refund_workspace_ai_credits(uuid, text) returns TABLE(transaction_id uuid, balance_after integer) |
| Stale recovery | Only public.recover_stale_ai_generation_request(uuid, uuid) exists. It returns TABLE(recovered boolean, outcome text) and enforces a five-minute stale threshold under row lock. The repository bulk RPC is absent. |
| Request ledger | public.ai_generation_requests exists with actor/request/status/result/debit-link fields; prompt_hash requires exactly 64 lowercase hex characters. |
| Agent tasks | public.ai_tasks already has actor_id, plan, error_code, updated_at and completed_at. |
| Media | public.media_assets and public.media_asset_inspections exist; inspections also include updated_at. |
| Storage | The only observed bucket is private workspace-media; no legacy media bucket exists. |

The Staging debit/refund RPC argument and result contracts match the current Edge Functions. The underlying ledger schema is different and must remain intact; do not add kind/idempotency_key just to satisfy the repository migration.

## Adapter implemented

- The existing workspace entitlement adapter continues to use feature_entitlements.enabled/limit_value for the repository 001–007 lineage.
- If and only if that relation is missing, it delegates to staging-feature-entitlement.mjs and reads user_entitlements plus workspace_entitlements using the service-role client.
- Staging feature names are allow-listed to ai_agent, ai_image and ai_video.
- Precedence: explicit user false denies; explicit user true grants and overrides workspace false; otherwise only explicit workspace true grants. Missing rows/keys and malformed values fail closed. No access is inferred from the plan name.
- Agent, Image and Video now pass the authenticated user ID to the entitlement adapter.
- The shared stale-recovery adapter prefers the repository bulk RPC. If and only if it is missing, it selects pending requests older than five minutes in request_id keyset order and calls Staging's existing singular row-locked recovery RPC. It advances with a stable request_id cursor rather than OFFSET, so changing earlier rows from pending to failed cannot skip later rows. The SQL function owns refunds and all ledger writes.
- Unexpected errors fail closed. The adapter does not mint or directly alter credits.
- A further live-RPC contract check found that Staging's consume function returns and stores the selected pool's pre-debit balance in the field named balance_after. The Edge adapter now verifies the returned debit ledger row and normalizes API responses by subtracting the debit amount; unlimited-usage rows (delta = 0) remain unchanged. A mismatched ledger row or lookup error triggers a refund attempt and fails the request closed. The underlying Staging ledger column remains pre-debit until a separately reviewed database-function migration corrects it.

No provider request is enabled by this adapter. Existing master and feature kill switches remain mandatory; Image and Video remain disabled by default.

## Disposable runtime snapshot

- tests/fixtures/staging-ai-schema-contract.sql is a sanitized PGlite contract fixture derived from observed table columns and RPC signatures, with no production rows or secrets.
- tests/fixtures/staging-ai-runtime.sql includes the observed AI ledger/request tables, indexes, entitlement tables, auth-role stubs, selected RLS policies/grants, and the actual Staging private.consume_workspace_ai_credits, public.consume_workspace_ai_credits, public.refund_workspace_ai_credits and public.recover_stale_ai_generation_request function bodies copied from read-only catalog inspection.
- tests/functions/staging-ai-contract.test.mjs checks the schema and RPC signatures and exercises 205 pending requests through keyset pagination.
- tests/functions/staging-ai-runtime.test.mjs executes those real function bodies in disposable PGlite and verifies debit/idempotency, changed-amount rejection, workspace-client denial, idempotent refunds, stale recovery/refund, no-debit recovery, fresh-request protection, prompt-hash constraints, selected RLS behavior and balance normalization.
- The same runtime fixture includes the observed ai_tasks and media_assets actor/workspace policies, browser denial for media_asset_inspections, the private workspace-media bucket contract, path validation and private.is_media_content_validated gate used by Storage object reads. Tests verify task actor ownership, client denial, inspection privacy, validated-only object reads and invalid upload path rejection. Storage API execution itself is not emulated; authenticated Storage grants in this fixture exist only to exercise RLS predicates in PGlite.
- A further read-only Storage policy review found that the live workspace_media_update policy checks workspace membership and path shape but does not check inspection state. A validated media object is therefore still eligible for authenticated SQL-level UPDATE (and Storage upsert requires SELECT + UPDATE). The media-storage Edge Function uses createSignedUploadUrl(..., { upsert: false }) and new unique media keys, so authenticated object UPDATE is not required by that upload flow. A PGlite regression reproduces the policy-level overwrite permission and confirms that dropping this UPDATE policy denies authenticated UPDATE. See docs/STAGING_STORAGE_UPDATE_POLICY_REMEDIATION.sql. This does not emulate a Storage HTTP upload; verify with the Storage API on disposable Staging before any hosted change.
- tests/functions/functions.test.mjs covers entitlement precedence, stale-recovery fallback and balance normalization.
- tests/security/run.mjs retains the repository 001–007 RLS suite and adds regression checks for Staging entitlement precedence and shared adapter wiring.

This is a **focused sanitized runtime snapshot, not a full Staging clone**. It does not reproduce every live table, RLS policy, grant, trigger, the Supabase Storage API runtime, all Edge Function dependencies or the hosted Supabase/PostgREST runtime. Those remain required for final end-to-end validation.

## Migration safety — still blocked

The existing 20261213190000_ai_backend_foundation_compatibility.sql remains tied to the repository's 001–007 foundation. It references ledger fields and helper functions absent from Staging and attempts to replace the Staging stale-recovery function with a different return type. PostgreSQL does not permit changing a function return type through CREATE OR REPLACE.

**Do not apply that migration to Hosted Staging.** The runtime adapter does not make the migration compatible and is not permission to deploy it. A pre-DDL guard now detects the observed Staging markers (usage_amount, subject_user_id and workspace_entitlements) and raises a clear exception before any migration DDL; the disposable migration-guard test confirms no legacy columns/indexes are added. This is an accidental-deployment safety stop, not a compatibility fix. A separate migration decision remains: prove Staging already satisfies every required runtime contract and deliberately skip incompatible foundation DDL, or design a Staging-specific migration preserving the existing ledger/RPC lineage. Test that decision against a disposable sanitized snapshot including policies, grants and real function bodies before any hosted change.

No hosted Staging or Production writes, Storage changes, provider calls, secret changes, payment changes or main changes were made. No paid Supabase branch was created; the $0-only constraint remains in force.

### Follow-up code-path audit — upload/overwrite dependencies

A source audit of the three Edge Function write paths on this branch confirms:

- `media-storage` creates a fresh `media_id`, a separate fresh UUID in the object key, and a signed upload URL with `upsert: false`. Completion downloads and inspects that exact object, then changes only the private inspection row from pending to validated. The signed-download action requires validated inspection state.
- `ai-image-generate` and `ai-video-generate` each create a fresh media UUID and unique generated object key, and call Storage `upload(..., { upsert: false })`. They use signed URLs for reads/replay and remove their own newly created object on failure; neither path updates an existing Storage object.
- `ensurePrivateWorkspaceMediaBucket` only reads bucket configuration and, if absent, creates the bucket. It does not update an existing bucket or Storage object.
- The inspected Edge Function source therefore has no dependency on authenticated object UPDATE or Storage upsert. This is source-level evidence only; it does not prove that every frontend/legacy caller or external client avoids UPDATE.

Before accepting the candidate policy removal, the disposable Storage API test must still exercise signed upload and completion, rejected overwrite of an existing validated key, signed download, deletion/cleanup, and any app-facing delete/versioning workflow. In particular, confirm that removing the authenticated UPDATE policy does not break legitimate user-facing asset replacement; such replacement should create a new media asset/key rather than mutate a validated object. No hosted policy change has been made.


## Legacy speech-to-text safety gate

- The legacy `ai-stt-transcribe` endpoint remains disabled by default and rejects requests before multipart parsing, provider configuration, or outbound provider requests unless `PROMORA_LEGACY_AI_STT_ENABLED=true` is explicitly set.
- Do not enable it under the current $0-only policy. Its historical billing flow computes duration-based credits only after the provider has processed the upload; that is not a safe pre-authorized reservation model. Refund recovery now tracks a successful debit before job linkage and surfaces `credit_refund_pending` rather than silently swallowing refund failures, but this does not make post-use charging suitable for production.
- Re-enable only after a separately reviewed reservation/cap design, verified provider cost/quota policy, and end-to-end tests. No provider request or hosted setting was changed by this work.
