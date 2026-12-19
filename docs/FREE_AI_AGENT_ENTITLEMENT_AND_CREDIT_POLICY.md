# PROMORA Free AI Agent Entitlement and Credit Policy

**Status: design decision record — not an activation approval**

This document records the current product direction and the remaining decisions needed before enabling the Free AI Agent. It intentionally does not choose a credit grant amount or turn on any AI provider.

## Confirmed product direction

- PROMORA should offer Free credits now; paid plans may be considered in the future.
- Do not activate paid plans, billing, paid providers, or per-generation charges as part of this work.
- Do not describe any external provider's free tier as unlimited or quota-free.
- Keep AI Image and AI Video disabled until a genuinely $0 provider path is verified and separately approved.
- The current AI Agent implementation charges **20 PROMORA credits per campaign task**. This is an implementation value, not a decision about the initial Free allocation.

## Decisions still pending

The user has not approved a numeric signup grant. Earlier discussion floated 100, 200, and 500 credits as examples only; none is an approved value.

The following are also proposals, not approved policy:
- one-time signup grant;
- no monthly refill initially;
- no expiry.

Do not implement any of these as production behavior until the amount and grant/renewal/expiry rules are explicitly approved. In particular, do not infer an amount from Cloudflare Neurons or from proposed image/video prices.

## Keep provider units separate

- **PROMORA credits** are application ledger units recorded in `public.ai_credit_transactions`.
- **Cloudflare Neurons** are an external infrastructure quota. The previously discussed 10,000 Neurons/day is not 10,000 PROMORA credits and must never be converted 1:1.
- **Gemini Free Tier** has model/project-specific request and token quotas. It is not unlimited; quota exhaustion must fail clearly and must never trigger paid fallback or billing activation.

## Required entitlement contract

1. Use `public.feature_entitlements` as the single explicit AI feature allow-list for this foundation.
2. Missing or disabled `ai_agent` rows must fail closed. Do not infer entitlement from a workspace plan name.
3. Only an explicitly eligible Free workspace may receive `ai_agent`; never seed `ai_image` or `ai_video` in this policy.
4. Provisioning must be server-controlled. Workspace owners, admins, members, and clients must not be able to self-grant entitlements or credits through client-side RPCs.
5. Keep the master AI provider kill switch off until provider eligibility, data-use acknowledgement, and runtime configuration are verified.

## Required credit-grant contract (after amount approval)

Use the existing `ai_credit_transactions` ledger. Do not create a second ledger.

- A signup grant must be a positive, bounded `grant` transaction.
- Use a stable per-workspace, policy-versioned idempotency key, for example `free-agent-signup:v1:<workspace_id>`.
- The grant must be applied atomically with a workspace lock and the existing ledger idempotency protection.
- Replaying signup triggers, rerunning backfills, retrying provisioning, or changing a workspace plan must not mint another grant.
- Do not create recurring grants unless a renewal cadence and cap are explicitly approved.
- Do not allow browser roles to invoke a general-purpose credit-mint operation.
- Keep audit information sufficient to identify the grant policy version and workspace without logging secrets or private campaign content.

## Required regression tests

Run against disposable Postgres/PGlite only; do not apply migrations to hosted Supabase as part of this work.

- New Free signup: exactly one grant after an approved amount is configured.
- Existing-workspace backfill: eligible workspace gets at most one grant.
- Trigger replay and concurrent provisioning: no duplicate grant.
- Plan transition away from Free and back: no second signup grant.
- Missing/disabled `ai_agent` entitlement: Agent denied.
- Ineligible workspace and client role: no self-grant and no Agent execution.
- Zero/insufficient balance: request fails without provider invocation.
- Repeated request ID: no duplicate debit or duplicate grant.
- Image/video entitlements remain absent/disabled.
- Provider quota exhaustion: clear unavailable response; no paid fallback.

## Release gate

The Free AI Agent is **not ready to enable** until:
- the Free entitlement eligibility rule is explicit and tested;
- the initial credit amount and renewal/expiry policy are approved;
- signup/backfill grant is idempotent and covered by disposable-database tests;
- the canonical migration lineage is reconciled with dependent PRs;
- the exact target Staging schema and $0 provider eligibility are verified;
- all required checks pass.

Until then, keep the PR Draft, keep provider master gates off, and do not change billing, hosted Supabase, or Production.
