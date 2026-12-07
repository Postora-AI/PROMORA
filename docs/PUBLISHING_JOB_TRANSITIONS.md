# Publishing job transition contract

The database owns state transitions; worker code must never update publishing_jobs or content_items directly.

- Claim: call `claim_due_publishing_jobs` and retain the returned lease token.
- Success: call `complete_publishing_job(job_id, workspace_id, lease_token)`. A replaced/expired lease returns false and must be treated as stale work. A valid completion atomically marks the job succeeded and content published.
- Failure: call `fail_publishing_job(job_id, workspace_id, lease_token, error_code, retry_after_seconds)`. It stores only a fixed allowlisted error code, retries only transient provider errors, caps attempts at five and retry delay at one hour, and returns `stale_lease` if the worker no longer owns the lease.
- Never pass provider response bodies, access tokens, request headers, exception messages or stack traces as error codes.
- A provider timeout after request submission is ambiguous. Reconcile by provider-side object lookup/idempotency before deciding to retry; the SQL helper does not make provider publishing exactly-once.
- All functions are service-role-only. They are not deployed or applied by this commit.


## Safety correction — 7 December 2026

- An expired lease at the five-attempt ceiling now marks both the publishing job and its scheduled/publishing content item as failed; the content record no longer remains indefinitely scheduled after its job is terminal.
- `provider_timeout_ambiguous` is recorded as a sanitized error but is deliberately excluded from automatic retry. The worker must reconcile the provider-side post before any retry decision; this avoids duplicate posts after an uncertain network outcome.
- The timeout error code remains allowlisted for diagnostics, but only `provider_rate_limited` and `provider_temporary` can enter the bounded automatic retry path.

## Validation note — GitHub Actions run #209

The workflow concluded SUCCESS for executed steps, including locked dependency install, `npm audit` (0 vulnerabilities), TypeScript/production build, and 29/29 security tests. Hosted Auth lifecycle (3), hosted cross-tenant RLS, and Preview browser tests (3) were skipped because staging/E2E secrets and `PROMORA_E2E_ENABLED` were not configured. The browser test step's green status is therefore not evidence of live browser execution.
