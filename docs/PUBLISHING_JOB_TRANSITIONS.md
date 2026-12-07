# Publishing job transition contract

The database owns state transitions; worker code must never update publishing_jobs or content_items directly.

- Claim: call `claim_due_publishing_jobs` and retain the returned lease token.
- Success: call `complete_publishing_job(job_id, workspace_id, lease_token)`. A replaced/expired lease returns false and must be treated as stale work. A valid completion atomically marks the job succeeded and content published.
- Failure: call `fail_publishing_job(job_id, workspace_id, lease_token, error_code, retry_after_seconds)`. It stores only a fixed allowlisted error code, retries only transient provider errors, caps attempts at five and retry delay at one hour, and returns `stale_lease` if the worker no longer owns the lease.
- Never pass provider response bodies, access tokens, request headers, exception messages or stack traces as error codes.
- A provider timeout after request submission is ambiguous. Reconcile by provider-side object lookup/idempotency before deciding to retry; the SQL helper does not make provider publishing exactly-once.
- All functions are service-role-only. They are not deployed or applied by this commit.
