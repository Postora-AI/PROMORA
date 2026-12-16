---
name: promora-engineering-review
description: "Use when implementing, auditing, or validating PROMORA changes involving frontend behavior, security, Supabase, Cloudflare Workers, AI Agent workflows, video/media, analytics, or exports. Enforce PROMORA's free-first, feature-branch, and evidence-based verification rules."
---

# PROMORA Engineering Review

Use this workflow for PROMORA repository work. Treat repository code and test output as evidence; do not infer that a feature works from documentation or a successful build alone.

## Before changing code

1. Read the relevant existing implementation, tests, migrations, and open-PR dependency context.
2. Identify the exact target branch and base. Create a dedicated feature branch from the approved base; never commit to `main` or Production.
3. Keep the change narrowly scoped. Preserve existing behavior and avoid duplicate implementations or migration-number collisions.
4. Respect the $0-first policy. Prefer already-installed dependencies and existing infrastructure. Do not add paid APIs, hosted services, new credentials, or usage commitments without explicit approval.
5. Do not touch Stripe/payment activation, production secrets, live OAuth credentials, or live social accounts unless explicitly requested.

## Security and tenancy review

For every changed behavior, trace authentication, authorization, workspace membership, tenant boundaries, storage access, and server/client trust boundaries.

- Keep provider secrets and Supabase service-role credentials server-side.
- Never trust user-editable profile metadata for authorization.
- Require workspace-scoped authorization on reads, writes, generated media, exports, and background jobs.
- Review RLS policies, views, functions, grants, storage policies, and privileged operations together.
- Check replay/idempotency, retries, duplicate jobs, stale leases, refunds/credit accounting, and failure recovery where relevant.
- Inspect dependency changes and lockfiles. Do not claim a security scan passed unless it was actually run and its output inspected.

## Supabase changes

1. Read the current Supabase guidance and verify the actual target project/environment.
2. Inspect existing migrations and deployed schema before proposing a migration. Do not infer that a migration is applied from its filename or a historical report.
3. Use the repository's established migration workflow; avoid duplicate or conflicting migration sequence numbers.
4. Verify RLS and tenant isolation for both positive and negative cases.
5. Run relevant SQL tests/advisors/integration tests when available. Clearly mark hosted tests as skipped when credentials or staging access are unavailable.
6. Never change a live database just to make a branch's tests pass.

## Frontend QA

For rendered UI changes, define the flow as entry route -> user action -> expected visible state. Run the project's existing lint, typecheck, build, unit/e2e tests as applicable. When a browser is available, verify page identity, meaningful content, console errors, desktop/mobile layout, and the target interaction after reload. A successful build alone is not rendered QA.

## AI Agent and media workflows

- Verify the real provider connection and server-side execution path before calling a feature "real AI".
- Check workspace authorization, input validation, rate/credit accounting, idempotency, timeout/retry handling, safe error messages, and persisted output.
- For media, verify format/dimensions/duration/size constraints, private storage ownership, signed access, processing status, and cleanup/recovery.
- For video rendering, inspect the existing runtime and deployment limits before adding a rendering framework or external service. A library example is not proof that the required rendering infrastructure is available.
- Distinguish provider-generated content from mock/demo/sample data.

## Analytics and exports

Define each metric's source, grain, time zone, freshness, aggregation, and access scope. Validate missing/duplicate rows and reconcile totals before presenting a dashboard or export. Keep exported files within the same workspace authorization boundary as the source data.

## Completion report

Report only evidence-backed status:

- **Done:** exact files/behavior changed.
- **Tests:** exact commands/checks and results.
- **Not tested:** hosted integrations, browser paths, or providers that were unavailable.
- **Remaining / pending:** unresolved risks and next dependency.
- **CI / Preview:** actual status and link when available.

Never claim a task is complete because a plan or document was written. Never merge a Draft PR or deploy to Production as part of this workflow.
