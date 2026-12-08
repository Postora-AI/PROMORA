# Workspace Context and Isolation

## Context resolution
- Workspace authority comes from the authenticated user's `workspace_members` rows only.
- `profiles.role` is platform-level and is not used to authorize workspace data.
- A single membership may be selected automatically; multiple memberships require an explicit choice.
- Missing membership, missing workspace metadata, invalid roles, or stale account requests fail closed.

## Browser preview storage
- Demo seed records are available only when Supabase is unconfigured and explicit demo mode is enabled.
- Authenticated preview records are namespaced by both user ID and workspace ID.
- Switching workspaces remounts the store.
- Client-role accounts do not load local workspace preview records; the in-memory store also remounts when their selected workspace changes.
- Browser-local preview records are not presented as hosted database data.

## Brand Profile
- Reads include the selected `workspace_id` and are subject to Staging RLS.
- Workspace owners/admins may save; members may read; clients are denied.
- The editor maps database fields to the existing form model without changing product content.
- Upsert payloads always include the selected workspace ID.

## Test coverage
- `tests/workspace/workspace.test.mjs`: membership roles, active selection, account-switch staleness.
- `tests/workspace/workspace-data.test.mjs`: client restrictions, scope validation, owner/admin write policy.
- `tests/workspace/workspace-integration.test.mjs`: user/workspace storage isolation, client store isolation, demo-seed rules, brand mapping and workspace-scoped payloads.

## Remaining live validation
Hosted end-to-end verification requires a legitimate Staging test account with actual workspace memberships and records. No Staging data or schema is seeded by this change.
