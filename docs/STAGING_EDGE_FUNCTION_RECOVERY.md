# Staging Edge Function Recovery Inventory

**Project:** PROMORA Staging (`nppeoxaamraysxxrgiak`)  
**Snapshot date:** 2026-12-08  
**Purpose:** Document the exact deployed Edge Function source recovered to this review branch. This is not a deployment manifest.

## Deployed functions

| Function | Deployed version | Active | Gateway `verify_jwt` |
|---|---:|---|---|
| `media-storage` | 2 | yes | true |
| `ai-image-generate` | 3 | yes | false |
| `workspace-invite` | 4 | yes | true |
| `publishing-worker` | 3 | yes | false |
| `ai-agent` | 5 | yes | false |
| `ai-video-generate` | 7 | yes | false |
| `meta-oauth` | 9 | yes | false |
| `ai-generate` | 5 | yes | true |

All 16 recovered files (two per function) were fetched from GitHub and compared with the corresponding deployed Staging file contents. All comparisons were byte-for-byte identical at the time of the check.

## Environment variable names referenced by deployed source

The lists below are names only. Secret values and actual configured presence were not queried.

| Function | Referenced names |
|---|---|
| `media-storage` | `PROMORA_ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| `ai-image-generate` | `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL`, `PROMORA_ALLOWED_ORIGINS`, Supabase runtime keys |
| `workspace-invite` | `PROMORA_ALLOWED_ORIGINS`, `PROMORA_INVITE_REDIRECT_URL`, Supabase runtime keys |
| `publishing-worker` | `META_GRAPH_API_VERSION`, `META_TOKEN_ENCRYPTION_KEY`, `PROMORA_ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| `ai-agent` | `GEMINI_AGENT_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `PROMORA_ALLOWED_ORIGINS`, Supabase runtime keys |
| `ai-video-generate` | `GEMINI_API_KEY`, `GEMINI_VIDEO_MODEL`, `PROMORA_ALLOWED_ORIGINS`, Supabase runtime keys |
| `meta-oauth` | `META_APP_ID`, `META_APP_SECRET`, `META_FRONTEND_RETURN_URL`, `META_GRAPH_API_VERSION`, `META_REDIRECT_URI`, `META_TOKEN_ENCRYPTION_KEY`, `PROMORA_ALLOWED_ORIGINS`, Supabase runtime keys |
| `ai-generate` | `GEMINI_API_KEY`, `GEMINI_MODEL`, `PROMORA_ALLOWED_ORIGINS`, Supabase runtime keys |

## Gateway authentication caution

Five deployed functions have `verify_jwt=false`. Source inspection found explicit application-level authentication for the user-facing AI functions and Meta OAuth account-management paths. The publishing worker uses its own `x-publishing-worker-secret` check and obtains the expected value through the service-role-only `get_publishing_worker_secret()` RPC. Do not change gateway JWT settings without testing the corresponding request/authentication flow.

## Database dependency check

The recovered functions reference 12 distinct public tables and 9 public RPCs. All were present in Staging during the read-only check. Selected security-sensitive RPC definitions were inspected:
- `private.consume_workspace_ai_credits` is `SECURITY DEFINER`, requires `auth.uid()`, checks workspace membership, validates amounts and request IDs, and takes an advisory transaction lock.
- `public.get_publishing_worker_secret` is `SECURITY DEFINER`, explicitly requires the JWT role to be `service_role`, and has execute ACL for `postgres` and `service_role`.

## Explicit non-actions

- No secret values were retrieved, changed, or printed.
- No Edge Function was deployed.
- No migration was applied and no database object was modified.
- Publishing Cron was not activated; no publishing action was triggered.
- Production and `main` were not changed.
- Stripe, checkout, and payment setup remain on hold.

## Remaining validation

This snapshot has not yet passed a Deno check, production build, isolated runtime integration tests, or live provider tests. Current application callers, schema/migration history, and source configuration still require reconciliation before any deployment decision.
