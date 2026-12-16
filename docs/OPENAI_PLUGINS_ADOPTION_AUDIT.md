# OpenAI Plugins Repository Adoption Audit for PROMORA

**Status:** Research and developer-workflow proposal  
**Upstream reviewed:** https://github.com/openai/plugins  
**Target:** PROMORA only  
**Cost policy:** $0-first; no new paid provider, hosted service, or usage commitment without explicit approval.

## Executive decision

Use the OpenAI Plugins repository as a source of repeatable engineering workflows and implementation patterns. Do **not** copy every plugin into the PROMORA runtime or describe Codex skills as end-user product features. These examples are primarily developer-agent plugins; their skills can guide implementation, review, and QA.

No production integration, provider activation, credential change, database migration, or billing change is authorized by this audit.

## Prioritized adoption map

| Upstream example | PROMORA application | Adoption decision | Cost / risk note |
|---|---|---|---|
| `build-web-apps` — frontend testing/debugging | Reproducible browser QA, responsive checks, interaction proof, console review | Adopt workflow; use existing test stack first | Avoid adding paid browser services or unnecessary dependencies |
| `codex-security` — security diff scan, threat model, validation | Review every changed file and trace auth, tenant isolation, storage, secrets, and deployment paths | Adopt review checklist; run available repo-native scanners | Do not claim a scan ran unless tool evidence exists |
| `supabase` and Supabase Postgres best practices | RLS, auth, SQL, migration provenance, query/index and concurrency review | Apply whenever Supabase is touched | No live schema changes without verified staging target and explicit task scope |
| Cloudflare Workers / Agents SDK patterns | Stateful AI-agent orchestration, retries, queues, durable jobs, MCP boundaries | Evaluate against existing Worker architecture before adding packages | Check free-tier limits and pricing before any service choice |
| `remotion` | Video composition, captions, media metadata, render validation | Use as a design/implementation reference for Video Studio | Do not introduce a rendering dependency until current pipeline and deployment limits are audited |
| `data-analytics` | KPI definitions, source-quality checks, dashboard and export QA | Adopt metric definitions and validation workflow | No fabricated metrics; distinguish provider data from demo/derived data |
| `figma` | Design-system consistency and design-to-code review | Optional when a real Figma source is available | No dependency on paid Figma access |

## Implementation sequence

1. **Quality and security first:** apply the frontend QA and security-diff review workflows to active PROMORA changes. Preserve existing branch/PR dependencies; do not merge overlapping PRs merely to adopt these practices.
2. **Supabase safety:** use current Supabase documentation and the project’s actual staging configuration before any database/auth/storage change. Treat historical project IDs or stale migration notes as unverified until checked.
3. **AI Agent architecture:** map current Gemini calls, authenticated workspace context, credit accounting, retries, idempotency, and observability before considering Agents SDK adoption. Keep provider credentials server-side.
4. **Video Studio:** inspect current video pipeline, rendering runtime, storage, and cost ceilings before choosing Remotion components or adding packages.
5. **Analytics and exports:** define metric grain, source, freshness, access policy, and export consistency before adding dashboards or report formats.

## Non-negotiable PROMORA guardrails

- Work on a dedicated feature branch and open a **Draft PR**; never write to `main` or Production for this work.
- Do not modify Stripe, billing, payment activation, production secrets, OAuth credentials, or live social connections.
- Keep the current free-only constraint: prefer existing infrastructure and free/open-source tooling. A free trial is not a free integration.
- Do not add a new runtime dependency, MCP server, plugin manifest, paid API, or hosted service unless it solves a demonstrated need and its cost/permissions are checked.
- Never place Gemini, Meta, Supabase service-role, or other private credentials in browser code, committed files, logs, or chat.
- For Supabase changes, verify the exact project/environment, inspect migration history, apply RLS/tenant-isolation checks, and test the resulting behavior. No live migration based only on historical notes.
- Preserve current product behavior and PR dependency chains. Avoid duplicate migrations, duplicate feature implementations, and unrelated refactors.
- Report **done / remaining / pending**, tests actually run, skipped tests, Preview/CI status, and blockers. A build passing is not proof of browser, hosted Supabase, Meta, or real-provider integration.

## Evidence and upstream references

- OpenAI Plugins repository: https://github.com/openai/plugins
- OpenAI plugin packaging and marketplace guide: https://developers.openai.com/plugins/build/plugins
- OpenAI frontend QA example: https://github.com/openai/plugins/tree/main/plugins/build-web-apps/skills/frontend-testing-debugging
- OpenAI security review example: https://github.com/openai/plugins/tree/main/plugins/codex-security/skills/security-diff-scan
- OpenAI Remotion example: https://github.com/openai/plugins/tree/main/plugins/remotion
- OpenAI data analytics example: https://github.com/openai/plugins/tree/main/plugins/data-analytics
- Supabase skill and security guidance: https://github.com/openai/plugins/tree/main/plugins/supabase

## What this change does not do

This documentation does not install a plugin into PROMORA users' accounts, connect an MCP server, alter the app runtime, add an AI provider, or prove any feature is implemented. It establishes a safe, reusable adoption plan for future PROMORA development.
