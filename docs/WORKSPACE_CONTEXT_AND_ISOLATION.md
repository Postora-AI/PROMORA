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

## Workspace Content, Calendar and Drafts

- `content_items` is the canonical workspace-owned content record for drafts, scheduled items, approval-pending items, and published history; no duplicate calendar/scheduled-post table is introduced.
- The Content Calendar displays rows with a non-null `scheduled_at`. Drafts with no schedule remain in the Drafts view and do not appear as calendar events.
- Calendar create, edit, and drag-to-reschedule actions write `scheduled_at` and status through the authenticated Supabase client. The status is `pending_approval` for approval-required content and `scheduled` for automatic-mode content.
- Published records are not draggable or editable from the calendar. Workspace Clients see only assigned content allowed by the existing RLS policies and cannot create, schedule, update, or delete content.
- Workspace Owners/Admins may delete content; Owners/Admins/Members may create and update it, matching the inspected Staging `content_items` policies.
- Scheduled Posts, Published Posts, Drafts, Overview and Calendar read from the same workspace-scoped query. Every query filters by the selected `workspace_id`; RLS remains authoritative.
- The local demo store remains active only when Supabase is unconfigured. Configured accounts do not fall back to browser demo posts if workspace membership or database reads fail.
- Calendar time input is converted from the browser's local timezone into an ISO timestamp for `scheduled_at`. The automation-preferences panel remains a local preview and is not saved to hosted automation settings.
- These UI changes record schedule metadata only. They do not call Meta APIs, publish posts, start background jobs, or change live publishing infrastructure.

## Content calendar test coverage
- `tests/workspace/workspace-content-mapping.test.mjs`: database-to-calendar mapping, pending approval status conversion, local schedule serialization, platform/content-type mapping.
- `tests/workspace/workspace-data.test.mjs`: Owner/Admin/Member content-write permissions and Owner/Admin-only deletion policy.
- Hosted E2E verification remains blocked until Staging has a legitimate workspace with Owner/Admin/Member/Client membership rows and representative content records.

## Workspace draft editor

- Workspace Drafts links open Content Studio with the exact `content_items.id` in the query string.
- Content Studio resolves that ID only from the active workspace's authenticated, RLS-filtered content list; it accepts only rows whose status is `draft` and whose `scheduled_at` is null.
- Saving an existing draft updates that same row with explicit `workspace_id` and `id` filters, plus database filters requiring an unscheduled draft. The row ID and draft status are preserved; the operation never inserts a duplicate.
- Owners/Admins/Members can edit; Clients and unresolved workspace contexts are read-only. Client editor fields are disabled and the Drafts list presents a view-only action.
- Configured workspaces save drafts through the database adapter; they do not silently fall back to browser-local posts. Scheduling is routed to Calendar, while unconfigured demo mode retains its local preview behavior.
- A row that is no longer an unscheduled draft, is outside the active workspace, or is not visible under RLS cannot be loaded or updated through this editor.


## Calendar edit-state guard

- Calendar edits and drag-to-reschedule operations target the existing content_items.id within the selected workspace_id; they do not insert a replacement row.
- The update adapter applies a database-side status allowlist (scheduled, pending_approval, failed) in addition to the workspace and row-ID filters. Published, currently publishing, draft, and unknown-status rows cannot be changed through the Calendar schedule editor.
- The Calendar UI hides the edit action and blocks opening the editor when the source row is not in an editable status. The database filter remains the final guard if UI state is stale or a request is made directly.
- Client review actions remain separate from editing and only operate on content visible under the Client's explicit-assignment RLS policy. Review decisions append history and do not publish or change scheduling status.

- Calendar modal deletion now calls the workspace delete adapter and refreshes the workspace query; the local preview store is used only in unconfigured demo mode. The modal delete control is hidden from workspace Members and Clients, matching the Owner/Admin delete policy.

- Drag handles and drag-start are also disabled unless the source database row is in the same editable-status allowlist; the adapter still enforces the allowlist on every update.


## Video Studio workspace isolation
- Video Studio now consumes the shared Workspace Context and uses the explicitly selected active workspace ID. It no longer queries the first membership row independently or guesses a workspace when a user has multiple memberships.
- Browser project settings are stored under a user-and-workspace-specific key. Switching accounts or workspaces remounts the editor with a fresh project state; unresolved workspace contexts have no persistence namespace.
- Client members cannot open the local Video Studio editor because video projects are not yet persisted as shared review records. This avoids exposing another role's browser-local project data; Clients should review assigned content in Content Studio.
- Saving a Reel draft from Video Studio writes a workspace-scoped content_items draft for authenticated Owner/Admin/Member roles. In unconfigured demo mode it remains a clearly labelled local demo draft.
- Video project settings remain browser-local; uploaded media can be stored in private workspace storage. No media provider, publishing, or production integration was enabled by this change.

- Server-side clip generation and tab-audio transcription require the active verified workspace ID; local demo mode cannot send either request without workspace context.


## Image Studio workspace isolation
- Image Studio now uses the shared selected Workspace Context instead of querying the first membership row. Its component state is keyed by authenticated user, active workspace, and role.
- Client members cannot open Image Studio creation/editing controls; their allowed workflow is assigned-content review in Content Studio.
- Existing image assets are loaded from workspace-scoped media_assets rows and signed private-storage URLs. Uploads and AI edits record new workspace media asset rows when private storage is available.
- Creating a post from Image Studio writes a workspace-scoped content_items draft for authenticated Owner/Admin/Member roles. The media asset remains in the media library; direct media-to-content attachment is not yet supported and is stated in the UI.
- Text briefs remain browser-local. No image provider secrets, migrations, publishing, or production operations were changed.

## Social Accounts, Notifications and Workspace Settings

- Social account records are loaded only after the shared Workspace Context resolves an explicit active workspace; each query includes that `workspace_id` and remains subject to database RLS.
- Workspace Owners/Admins can update per-account publishing mode. Members are read-only and Clients cannot read social-account records. Disconnect remains server-only: the live RPC is not executable by `authenticated`, and the token vault explicitly denies browser roles.
- Meta OAuth/token exchange remains unavailable until the server flow binds OAuth state to the selected workspace and stores credentials in the server-side vault. The browser does not claim a connection or hold provider tokens.
- Notification reads and read-status updates include the active `workspace_id`, authenticated `user_id`, and (for a single update) notification ID. Notification category preferences are session-only because no workspace preference table exists in the reviewed schema.
- **Open Staging RLS finding:** the current `notifications_select` and `notifications_update` user-owned branches check `user_id = auth.uid()` but do not independently require current workspace membership. The browser adapter adds an explicit workspace filter, but direct-API tenant isolation still needs a restrictive membership predicate in a reviewed migration. No Staging policy was changed.
- Workspace name updates are restricted to the `workspace_owner` membership role and update only the selected `workspaces.id`. Publishing defaults and timezone remain preview-only because the reviewed schema has no workspace settings table.
- Team directory/invitations and MFA enrollment are not represented as completed settings workflows in the UI; no sample team members or local toggles are presented as live database state.

## Existing-account workspace migration

- Migration `007_existing_account_workspace_backfill.sql` repairs missing owner-membership rows for legacy workspaces and creates one free starter workspace for each existing authenticated account that has no workspace membership and does not already own a workspace.
- Missing profile rows are restored from `auth.users`; existing profile roles are never rewritten, and newly restored profiles receive only the safe platform default `user`.
- Workspace authority remains derived from `workspace_members`; `profiles.role` and user-editable metadata are never used as workspace authorization.
- Existing memberships, workspace plans, content, credits, subscriptions, social connections, and payment configuration are not modified.
- The migration is re-runnable and explicitly inserts owner membership even where the workspace-owner trigger is absent; installations with the trigger tolerate the duplicate through the membership primary key.
- Hosted application is gated on migration-history reconciliation. Staging currently has a timestamp-based migration ledger that does not match this repository's numbered source history, so this PR remains source-only and performs no hosted migration.
- Automated regression command: `npm run test:security` (PGlite executes the SQL against a disposable embedded PostgreSQL instance; it does not connect to hosted Supabase).
