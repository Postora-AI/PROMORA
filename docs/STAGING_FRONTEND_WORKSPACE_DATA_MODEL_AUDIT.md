# Staging Frontend Workspace & Data-Model Readiness Audit

**Date:** 2026-12-09  
**Inspected source:** `arena/05371413-promora`  
**Related recovery PR:** #16 (`recovery/staging-edge-function-source`)  
**Scope:** Read-only source inspection and implementation planning. No runtime, database, or hosted changes.

## Executive summary

The current frontend has authenticated-user state but does not yet have a real workspace context or a persisted workspace data layer. The current `StoreProvider` is a browser-local demo store: it seeds sample posts, tasks, notifications, and brand data, then persists them in `localStorage`. The application does not select a workspace, resolve a membership role, or scope these store records by `workspace_id`.

This is the primary integration blocker for safely wiring the recovered Staging `ai-agent`, `workspace-invite`, media-storage, and Meta OAuth contracts. Adding isolated function calls without first introducing a verified active-workspace context would risk sending missing/stale workspace IDs or displaying local demo rows as live records.

## 1. Authentication and workspace context

Verified in `src/lib/auth.tsx`:
- `AuthProvider` restores Supabase Auth sessions and listens for auth-state changes.
- The profile role is loaded from `profiles.role` using the signed-in user's ID.
- The profile role is treated as server-controlled and is not read from user-editable auth metadata.
- The auth context exposes session, user, profile role, loading state, and platform-admin status.
- It does not expose an active workspace ID, workspace list, membership record, or workspace-scoped role.

Verified in `src/main.tsx`:
- Provider tree is `BrowserRouter → AuthProvider → StoreProvider → App`.
- There is no WorkspaceProvider or equivalent active-workspace resolver.

Verified in `src/lib/store.tsx`:
- Posts, AI tasks, notifications, brand profile, media names, activity and theme are stored locally.
- Sample posts/tasks/notifications are seeded when browser-local values are absent.
- Credit usage is calculated from demo constants and local task data.
- No Supabase queries or workspace identifiers exist in this store contract.

Verified in `src/lib/supabase.ts`:
- Supabase client is created only from `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Demo access requires explicit `VITE_ENABLE_DEMO_DATA=true`; production must not enable it.

## 2. Schema facts and migration drift

The checked-in source migrations 001–005 are not a canonical representation of Staging. PR #15 records 44 applied Staging migrations and material schema/function drift. Do not replay the source migrations or apply migration 004 to Staging.

Source migration observations:
- Migration 001 creates `workspaces`, `workspace_members`, `profiles`, `brand_profiles`, `content_items`, `media_assets`, `ai_tasks`, `social_accounts`, and related tables.
- Migration 001's original workspace membership role check permits only `workspace_owner` and `workspace_member`.
- Migration 002 adds owner-specific membership policies and last-owner protection.
- Migration 004 defines `generation_jobs`, which is absent from Staging; Staging instead uses `ai_generation_requests`.
- Migration 005 adds the workspace-prefix media storage constraint as NOT VALID.

Staging observations verified directly through read-only Supabase schema inspection on 2026-12-09:
- Staging has 44 applied migration ledger entries, 21 public tables with RLS enabled, and 54 public policies.
- `workspace_members.role` has a validated CHECK allowing exactly `workspace_owner`, `workspace_admin`, `workspace_member`, and `workspace_client`; `profiles.role` separately allows platform roles only.
- The `workspaces.owner_id` column comment says it is a legacy creator reference and that workspace authorization is derived only from `workspace_members.role`.
- RLS permits a member to see membership rows only when they are not a workspace client, except that each user can see their own membership row; the client-specific self-row exception must be preserved in the UI.
- Staging has `ai_tasks`, `content_items`, `media_assets`, `media_asset_inspections`, and the current `ai_generation_requests` model.
- The media workspace-prefix constraint is present but not yet validated.
- Exact row counts at inspection time: `workspaces=0`, `workspace_members=0`, `content_items=0`, `ai_tasks=0`, `media_assets=0`, `ai_generation_requests=0`. This staging database therefore cannot yet prove a real user-to-workspace resolution flow or populated application data.
- The deployed Edge Function contracts depend on schema and RPCs that are not fully represented by the five source migration files.

Consequently, do not infer that the old source role check or old RLS policy definitions describe the current Staging authorization model.

## 2A. Direct Staging RLS and schema verification

Read-only inspection of the live Staging catalog confirmed the following details:

- `workspace_members` has primary key `(workspace_id, user_id)`; its validated role constraint accepts the four workspace roles listed above.
- `workspaces.owner_id` is non-null, but its column comment explicitly says it is a legacy creator reference; authorization is derived only from `workspace_members.role`.
- `workspace_members_select` permits workspace members to list membership rows only when they are not workspace clients; a user can still read their own membership row, and platform admins have a separate read path. The Team UI must therefore not assume that a client role can enumerate the whole team.
- The private authorization helpers confirm that membership, owner, and admin status are all derived from the authenticated user's row in `workspace_members`; `is_workspace_admin` treats owner/admin as administrators. `can_manage_workspace_member` allows an owner to manage roles, while an admin may manage only member/client roles.
- `private.can_client_access_content` grants client content visibility only when a matching `client_content_assignments` row exists for that client and content item. Client UI must not assume all workspace content is visible.
- `content_items_select` permits non-client workspace members to read workspace content, and separately permits client access only through `private.can_client_access_content(content_items.id)`. Do not bypass this with an unscoped query or client-side filtering.
- `content_items_insert/update` require workspace membership and explicitly exclude workspace clients; deletes require workspace-admin authorization.
- `ai_tasks_select/insert` exclude workspace clients. Updates additionally bind `actor_id` to `auth.uid()`; deletes require workspace-admin authorization.
- Browser roles are explicitly denied all access to `ai_generation_requests`, `media_asset_inspections`, and `meta_oauth_sessions`. Frontend code must not query these tables directly.
- `media_assets` reads/writes exclude workspace clients; deletion requires workspace-admin authorization. Its workspace-prefix storage constraint remains `NOT VALID`.
- The active `ai_generation_requests` model uses UUID `request_id`, `actor_id`, a SHA-256 `prompt_hash`, and a unique `(workspace_id, request_id)`; this is not the source migration 004 `generation_jobs` model.
- Generated Staging database types are committed as `src/lib/database.types.ts` for review and compile-time reference only. The file is a snapshot of Staging, not a migration or a guarantee that Production has the same schema; regenerate it after any approved canonical schema change.

These policies mean the workspace resolver should fetch the current user's own membership rows first, then load workspace metadata for those IDs under the same authenticated client. The frontend must treat RLS-denied results as authorization boundaries, not retry with elevated credentials.

## 3. Feature-by-feature readiness

| Feature | Current frontend | Staging backend | Readiness |
|---|---|---|---|
| Active workspace | No workspace selector/context | Workspace-scoped APIs and RLS | Blocked |
| Member list/invitations | Hard-coded demo rows; invite button only shows toast | `workspace-invite` v4 is active | Not integrated |
| AI Agent | Local timers, local task/post rows | `ai-agent` v5 persists drafts and AI tasks | Not integrated |
| Content feed | Browser-local sample posts | `content_items` exists with workspace RLS | Not integrated |
| Brand profile | Browser-local profile | `brand_profiles` exists | Not integrated |
| Media library | Local string list/direct upload code paths | Private `workspace-media` lifecycle with inspection | Contract mismatch |
| Social accounts | Frontend OAuth URL/state helper only | `meta-oauth` v9 has server-side exchange/candidate selection | Not integrated |

## 4. Safe implementation sequence

1. **Workspace context (first):** Add a dedicated workspace data layer that loads only the signed-in user's actual `workspace_members` rows (filter by the authenticated `user_id`), joins the corresponding `workspaces` metadata under RLS, resolves an active workspace, and exposes `workspaceId` plus the membership role. Do not infer membership from `workspaces.owner_id`: Staging explicitly comments that `owner_id` is a legacy creator reference and workspace authorization is derived only from `workspace_members.role`. Never infer the workspace role from `profiles.role`.
2. **No-workspace and ambiguity states:** Handle no memberships, multiple memberships, revoked access, session/account switches, and loading/error states. Never silently fall back to a demo workspace for an authenticated user.
3. **Membership list:** Query actual workspace membership data under the current user's JWT and Staging RLS. Map roles from the canonical Staging contract; do not rely on migration 001's obsolete two-role check.
4. **Persisted content read model:** Add workspace-scoped queries for `content_items`, `ai_tasks`, `brand_profiles`, and `media_assets`; keep demo seed data visibly separate and never merge demo rows into live results.
5. **Mutation adapters:** Only after the canonical table definitions, columns, grants, and RLS policies are reconciled, add the invitation and AI Agent adapters using the exact recovered contracts.
6. **Media and Meta:** Follow the dedicated media-storage lifecycle and recovered Meta OAuth protocol; do not use direct browser Storage access or put provider secrets/tokens in frontend code.
7. **Tests:** Add tests for workspace switching, account switching, stale async responses, no-workspace state, cross-workspace isolation, each membership role, RLS-denied writes, demo/live separation, invitation partial failure, AI Agent duplicate request IDs, and the guarantee that AI Agent success does not publish posts.

## 5. Required evidence before runtime integration

- A reviewed, source-controlled canonical Staging schema baseline (including membership roles, table columns, indexes, constraints, triggers, RPC definitions, grants, and RLS policies).
- A clear migration-history strategy that explains all 44 applied Staging migrations and resolves source-only migration 004.
- A tested workspace-context resolver using actual Staging memberships. Because current counts are zero, first provision/confirm a legitimate test user and workspace through the intended signup/onboarding path in an isolated test setup; do not seed or invent records in the hosted staging project as part of this audit.
- A schema-derived TypeScript data model rather than hand-guessed row shapes.
- Automated tests against a disposable database matching the reconciled schema.
- No hosted migration or Edge Function deployment as part of this work until separately reviewed and approved.

## Explicit non-actions

- No hosted SQL or migrations applied.
- No Edge Function deployed or replaced.
- No Storage bucket/policy, secret, Cron, or publishing setting changed.
- No Production or `main` branch change.
- No Stripe, checkout, or payment work.
