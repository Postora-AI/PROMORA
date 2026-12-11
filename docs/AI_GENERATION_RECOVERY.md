# AI generation request recovery

The AI generation endpoint uses `(workspace_id, request_id)` as its idempotency key. A request is first recorded as `pending`, then the authenticated workspace member's credit debit is recorded in the append-only credit ledger, and finally the model result is saved.

## Recovery behavior

Migration `20261207170000_recover_stale_ai_generation_requests.sql` adds the service-role-only RPC `recover_stale_ai_generation_request`.

When a client retries an existing idempotency key:

1. The Edge Function asks the recovery RPC to inspect the existing request.
2. The database locks that request row and returns without changing it unless it is still `pending` and at least five minutes old.
3. If a matching negative credit-ledger entry exists for the same workspace and request ID, the RPC calls the existing idempotent refund routine.
4. The request is marked `failed` only after the refund succeeds, or immediately if no debit was ever recorded.
5. The endpoint then reads the request record. A recovered request returns `request_failed_use_new_id`; callers must use a new UUID for a fresh generation.

The five-minute stale window is deliberately longer than the provider request's 25-second timeout. This recovery is retry-triggered; it does not run a background sweep. The database RPC is not executable by `anon` or `authenticated` roles.

## Deployment and verification

The migration must be applied to the isolated Supabase staging project before deploying the updated `ai-generate` Edge Function. Do not deploy this function version ahead of its migration: it will fail closed with `request_recovery_unavailable` when an existing idempotency key is retried and the RPC is missing.

CI validates the migration's locking, age threshold, refund call, status guard, and grants. A live database fault-injection test is still required to verify transaction rollback and refund behavior before production rollout.
