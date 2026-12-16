---
name: promora-ecc-engineering
description: "Apply ECC-inspired plan-test-implement-review-verify workflows to PROMORA changes. Use for feature work, bug fixes, refactors, security-sensitive changes, and multi-step engineering tasks."
---

# PROMORA ECC-Inspired Engineering Workflow

This is a PROMORA-local adaptation of engineering practices from the MIT-licensed Everything Claude Code (ECC) project. It is not a wholesale installation of ECC, does not install external agents or hooks, and does not add runtime dependencies.

## Required work loop

1. **Orient:** inspect the current branch, relevant files, tests, open PR dependencies, and existing behavior. Confirm the approved base and never work directly on `main` or Production.
2. **Plan:** write a small implementation plan with expected behavior, files likely to change, risks, and a test strategy. For multi-step changes, define checkpoints and stop conditions.
3. **Test first where practical:** reproduce the bug or add a focused failing test before changing implementation. Do not weaken or delete a test merely to make CI green.
4. **Implement narrowly:** make the smallest coherent change; preserve established architecture and avoid duplicate features, migration collisions, or unrelated refactors.
5. **Review from a fresh perspective:** inspect the complete diff for auth/RLS/tenant boundaries, secrets, input validation, unsafe rendering, resource limits, concurrency/idempotency, data loss, accessibility, and regression risks as relevant.
6. **Verify:** run the narrowest relevant tests, then typecheck/build and broader checks as appropriate. For UI, verify the actual user flow in a browser when available. For provider/database integrations, distinguish local mocks from hosted end-to-end evidence.
7. **Report:** state exact files/behavior changed, tests and results, what was not tested, remaining risks, and CI/Preview status. Never infer completion from a plan or build alone.

## PROMORA guardrails

- Keep all work on a dedicated feature branch and open a Draft PR. Do not merge or deploy without explicit approval.
- Preserve the user's $0-first policy. Do not introduce paid APIs, paid hosting, usage commitments, trial-only services, or capped models as unlimited.
- Do not change Stripe/payment activation, Production secrets, live OAuth credentials, or live social accounts unless explicitly authorized.
- Keep provider and service-role secrets server-side; never commit secrets or expose them in browser code/logs.
- For Supabase, verify the exact staging project and deployed migration state before any database mutation; test both allowed and denied tenant access.
- Prefer deterministic tests, bounded inputs/resources, explicit failure handling, and safe rollback/recovery.
- Do not claim real AI, media rendering, browser QA, or hosted integration unless that exact path was executed and evidence inspected.

## When to split work

Split changes into separate Draft PRs when they have different deployment risks, database dependencies, owners, or verification requirements. Keep documentation/tooling adoption separate from product-runtime changes.