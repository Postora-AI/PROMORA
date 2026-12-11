# PROMORA — Database Schema & RLS Audit

> Sources: `supabase/migrations/001_initial_schema.sql`, `002_security_hardening.sql`, `20261207010000_rls_helper_isolation.sql`, and `20261207020000_profile_role_guard_private_helper.sql`.
> **Status:** migrations 001–004 have been applied to the dedicated `postora-ai-rls-test` Supabase project only. The project contains no production data and is not connected to the public app. Production remains unconfigured and untouched.
> The initial 001 policy flaws are corrected by 002; migration 003 moves authorization helpers into a non-exposed `private` schema, revokes anonymous access, applies initPlan-safe policy calls, and adds missing foreign-key indexes. Migration 004 updates the profile role-escalation trigger to call the private admin helper after the public helper was removed.
> The RLS policies as written contain **critical privilege-escalation flaws** — see
> `SECURITY_VULNERABILITY_REPORT.md` (V-01…V-05) before applying this migration anywhere real.

## 1. Tables (13)

All tables live in schema `public`. `id` is `uuid primary key default gen_random_uuid()` unless noted.

### `profiles` (line 8)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK → auth.users(id) ON DELETE CASCADE | |
| full_name | text | |
| email | text | |
| role | text CHECK in (`super_admin`,`admin`,`user`,`workspace_owner`,`workspace_member`) DEFAULT `user` | ⚠ client-writable — see V-01 |
| created_at | timestamptz DEFAULT now() | |

### `workspaces` (line 17)
id, name (not null), owner_id → auth.users(id) CASCADE (not null), plan text DEFAULT `free` (⚠ client-writable — V-02), created_at.

### `workspace_members` (line 25)
PK (workspace_id, user_id); workspace_id → workspaces CASCADE; user_id → auth.users CASCADE; role CHECK (`workspace_owner`,`workspace_member`) DEFAULT `workspace_member`; created_at. ⚠ role escalation possible — V-03.

### `brand_profiles` (line 34)
workspace_id PK → workspaces CASCADE; business_name, website, industry, description, target_audience, location, preferred_language, brand_tone, brand_colors, products_services, marketing_objectives, content_preferences (all text); updated_at DEFAULT now() (no auto-update trigger — see §5).

### `social_accounts` (line 46)
id; workspace_id → workspaces CASCADE (not null); platform CHECK (`facebook`,`instagram`,`youtube`,`tiktok`,`linkedin`,`pinterest`); external_account_id text (not null); display_name; **token_ref text** (intended: encrypted reference managed server-side — ⚠ readable by any workspace member under current policy, V-04); token_expires_at; publishing_mode CHECK (`automatic`,`approval_required`) DEFAULT `automatic`; status CHECK (`connected`,`expired`,`revoked`,`error`) DEFAULT `connected`; created_at. UNIQUE (workspace_id, platform, external_account_id).

### `content_items` (line 60)
id; workspace_id CASCADE; title, caption, hashtags; platform DEFAULT `both`; content_type CHECK (`post`,`video`,`reel`) DEFAULT `post`; status CHECK (`draft`,`pending_approval`,`scheduled`,`publishing`,`published`,`failed`) DEFAULT `draft`; scheduled_at; publishing_mode DEFAULT `automatic`; media_asset_id → media_assets(id) ON DELETE SET NULL (FK added line 83); created_at; updated_at.

### `media_assets` (line 75)
id; workspace_id CASCADE; kind CHECK (`image`,`video`,`brief`); storage_key (intended R2 key); prompt; created_at.

### `publishing_jobs` (line 88)
id; workspace_id CASCADE; content_id → content_items CASCADE; social_account_id → social_accounts CASCADE; status CHECK (`queued`,`running`,`succeeded`,`failed`) DEFAULT `queued`; error_detail; attempts int DEFAULT 0; run_at; created_at.

### `ai_tasks` (line 100)
id; workspace_id CASCADE; instruction (not null); start_date, end_date (date); daily_posts, daily_videos int DEFAULT 0; platforms DEFAULT `both`; publishing_mode DEFAULT `automatic`; status CHECK (`planning`,`running`,`paused`,`completed`,`needs_attention`) DEFAULT `planning`; progress int DEFAULT 0; credits_used int DEFAULT 0; created_at.

### `ai_credit_transactions` (line 114)
id; workspace_id CASCADE; **delta int (not null)** — ⚠ members can INSERT positive deltas = self-granted credits (V-05); reason; balance_after; created_at.

### `subscriptions` (line 123)
workspace_id PK → workspaces CASCADE; plan DEFAULT `free` (⚠ member-writable — V-05); status DEFAULT `active`; gateway_customer_ref; current_period_end; updated_at.

### `notifications` (line 132)
id; workspace_id CASCADE; user_id → auth.users CASCADE (nullable); kind, title, body; is_read bool DEFAULT false; created_at.

### `audit_logs` (line 141)
id; actor_id → auth.users SET NULL; actor_role; workspace_id → workspaces SET NULL; action (not null); target; created_at.

## 2. Relationships (FK summary)

- `profiles.id`, `workspaces.owner_id`, `workspace_members.user_id`, `notifications.user_id` → `auth.users`
- Every workspace-owned table → `workspaces(id)` ON DELETE CASCADE (tenant deletion cascades)
- `content_items.media_asset_id` → `media_assets(id)` SET NULL; `publishing_jobs` → `content_items` + `social_accounts` CASCADE; `audit_logs.workspace_id` SET NULL (audit survives workspace deletion)
- No FK from `workspaces.owner_id` into `workspace_members` — ownership is tracked in two places (owner_id **and** membership role), which can drift out of sync (see §6)

## 3. Indexes

**None beyond PK/UNIQUE constraints.** There are no secondary indexes at all — in particular no indexes on `workspace_id` (the RLS filter column used by nearly every policy and query), `content_items(scheduled_at)`, `publishing_jobs(status, run_at)`, or `notifications(user_id, is_read)`. On a real dataset the scheduler query and every RLS check degrade to seq scans. Severity: Medium (performance/DoS-amplification). Fix: add `CREATE INDEX … ON …(workspace_id)` per table plus scheduler indexes.

## 4. Functions (2, lines 165–179)

```sql
create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid())
      or exists (select 1 from public.workspaces w
                 where w.id = ws and w.owner_id = auth.uid());
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role in ('super_admin','admin'));
$$;
```

Notes: `SECURITY DEFINER` + pinned `search_path` is correct practice and avoids RLS recursion. `is_workspace_member` conflates owner (via `workspaces.owner_id`) with member rows — see drift risk in §6. Neither function checks `auth.uid() is not null` explicitly, but `exists` comparisons against NULL correctly return false.

## 5. Triggers & grants — ABSENT

- **Triggers: none.** Consequences: `updated_at` columns never auto-update; **no `handle_new_user` trigger** to create a `profiles` row on signup (profile creation is left to the client — which is exactly what enables V-01); no audit-log trigger; no credit-balance maintenance.
- **GRANT/REVOKE: none in the migration.** Table privileges therefore depend entirely on Supabase project defaults (the `authenticated` role is typically granted DML by default; `anon` must be revoked explicitly). A production migration must state grants explicitly: e.g. `REVOKE ALL ON ALL TABLES … FROM anon; GRANT SELECT,INSERT,UPDATE,DELETE … TO authenticated;` and column-level restrictions for `social_accounts.token_ref`.

## 6. Every RLS policy (verbatim intent)

RLS is enabled on all 13 tables (lines 151–163). Policies:

| # | Policy (line) | Command | USING | WITH CHECK | Audit result |
|---|---|---|---|---|---|
| P1 | `profiles_own` (181) | ALL | `id = auth.uid() OR is_platform_admin()` | `id = auth.uid() OR is_platform_admin()` | 🔴 **CRITICAL V-01**: any user can UPDATE own row incl. `role` → self-promote to `super_admin` |
| P2 | `workspaces_member` (187) | ALL | `is_workspace_member(id)` | `owner_id = auth.uid()` | 🔴 **V-02**: any *member* (not just owner) passes USING → can UPDATE `plan`/`name` and DELETE the workspace |
| P3 | `workspaces_admin_read` (191) | SELECT | `is_platform_admin()` | — | OK for reads |
| P4 | `members_member` (195) | ALL | `is_workspace_member(workspace_id) OR user_id = auth.uid()` | `is_workspace_member(workspace_id)` | 🔴 **V-03**: any member can INSERT new members, UPDATE own role to `workspace_owner`, DELETE the owner's row |
| P5 | `<table>_workspace` ×9 (208, generated loop) | ALL | `is_workspace_member(workspace_id)` | same | 🔴 **V-04/V-05**: applies to brand_profiles, social_accounts, content_items, media_assets, publishing_jobs, ai_tasks, **ai_credit_transactions**, **subscriptions**, notifications — every member gets full CRUD incl. token_ref reads, credit minting, and plan changes |
| P6 | `audit_admin_read` (216) | SELECT | `is_platform_admin()` | — | OK — no client INSERT/UPDATE/DELETE policy ⇒ denied by default; service role writes. Correct pattern; replicate it for sensitive tables |

Permission model as intended vs as written: the *intent* (Owner > Member, admins platform-wide) is sound, but **no policy distinguishes owner from member**, and none distinguish read from write on sensitive tables. Client/Member roles beyond Owner/Member do not exist in the schema (the `profiles.role` enum includes them as platform roles, not workspace-scoped client access).

## 7. Cross-workspace / IDOR assessment

- Tenant scoping itself is present (every tenant table filters on `workspace_id` via `is_workspace_member`), so a user with **no** membership in workspace B cannot read B's rows through the client API — that part holds **if** table privileges don't bypass RLS (service role aside).
- The failures are *within*-workspace privilege escalations (member → owner → platform admin → billing/credits), detailed as V-01…V-05 in the vulnerability report. Once V-01 is exploited, `is_platform_admin()` returns true for every policy that consults it, collapsing the entire model.
- `notifications.user_id` is not enforced: any member can read/insert notifications addressed to any `user_id` in the workspace.

## 8. Recommended remediation order (do not apply as-is)

1. Lock `profiles.role`: revoke UPDATE on `role` from `authenticated` (column-level), or add a BEFORE UPDATE trigger rejecting role changes unless `is_platform_admin()`; add `handle_new_user` trigger creating profiles with role `user` server-side.
2. Split policies per command and role: owners-only UPDATE/DELETE on `workspaces` (never let members write `plan`); owners-only INSERT/UPDATE/DELETE on `workspace_members` (+ self-read).
3. `subscriptions` and `ai_credit_transactions`: **no client write policies at all** — service-role/webhook only (mirror P6). Grant SELECT to owners.
4. `social_accounts.token_ref`: move to a separate vault table with service-role-only access; revoke column SELECT from `authenticated`.
5. Add explicit GRANT/REVOKE statements, `workspace_id` indexes, scheduler indexes, and `updated_at` triggers.
6. Add RLS regression tests (see DEPLOYMENT_AND_TEST_REPORT.md) before connecting any real client.

---

## REMEDIATION UPDATE — Migration 002_security_hardening.sql

Forward-only corrective migration (001 preserved). Applied and tested via `tests/security/run.mjs`
(PGlite disposable Postgres): **18/18 security tests passed**.

- **New table:** `social_token_vault` (social_account_id UNIQUE FK CASCADE, workspace_id FK, encrypted_token, timestamps) — RLS enabled, **no client policies or grants** (service-role only). Existing `social_accounts.token_ref` values are migrated into the vault and nulled.
- **New helper:** `is_workspace_owner(uuid)` (SECURITY DEFINER, pinned search_path; EXECUTE granted to `authenticated`, revoked from PUBLIC/anon — same hardening applied to `is_workspace_member`/`is_platform_admin`).
- **Triggers:** `handle_new_user` (profile bootstrap, fixed role `user`, + backfill), `prevent_profile_role_escalation`, `guard_last_workspace_owner`, `set_updated_at` on brand_profiles/content_items/subscriptions/vault. Trigger functions have EXECUTE revoked from client roles.
- **Policies replaced with per-command versions:** profiles (no client INSERT; role column revoked), workspaces (owner-only UPDATE/DELETE; `plan`/`owner_id` column-revoked), workspace_members (owner-only manage + last-owner guard), social_accounts (member-read metadata only, owner manage, token_ref column revoked), ai_credit_transactions (client SELECT only — append-only ledger), subscriptions (owner-read only), brand_profiles (owner manage), content/media/tasks (member create/edit, owner delete), publishing_jobs (member read, owner manage), notifications (recipient/owner scoped), audit_logs (admin-read retained).
- **Indexes (15):** `workspace_id` on all tenant tables, `(status, run_at)` on publishing_jobs, `(scheduled_at)` partial on content_items, `(user_id, is_read)` on notifications, `(workspace_id, platform)` on social_accounts, `(user_id)` on workspace_members.
- **Grants:** explicit REVOKE ALL from anon/authenticated, then least-privilege GRANTs per table (column-level where sensitive).

Per-finding status: see SECURITY_VULNERABILITY_REPORT.md remediation table. Remaining: apply to a staging
Supabase project and re-run the suite against real Supabase roles before production.


## 9. Migration 003 — private helper isolation and policy optimization

Applied to the isolated Supabase RLS test project on 2026-12-07 and verified:

- Authorization helpers now live in the non-exposed `private` schema, not `public`.
- Anonymous role has **no schema USAGE and no function EXECUTE** on these helpers; authenticated policy evaluation retains the required access.
- Legacy public helper RPCs were removed after every RLS policy was migrated to the private helpers.
- Direct `auth.uid()` policy references use `(select auth.uid())` to avoid per-row re-evaluation.
- Added indexes for remaining foreign keys: audit log actor/workspace, content media asset, publishing job content/social account, and workspace owner.
- Verification query: 14/14 public tables have RLS enabled; no unexpected RLS-enabled table is missing a policy. The `social_token_vault` intentionally has no client policy/grant and remains service-role-only.
- Supabase Advisor no longer reports SECURITY DEFINER helper exposure or auth RLS initPlan warnings. Informational unused-index notices are expected on an empty test database and should be reassessed after representative data/query load.

**Remaining verification:** execute authenticated multi-tenant positive/negative requests through real Supabase Auth JWTs, then validate on a separately provisioned staging project before production. The current PGlite suite is a disposable PostgreSQL harness, not a substitute for live JWT integration tests.


## 10. Migration 004 — profile role guard compatibility

Applied to the isolated Supabase RLS test project on 2026-12-07.

- Migration 003 removed the old public.is_platform_admin() helper after moving it to private.
- The profile role-escalation trigger from migration 002 still referenced the removed public helper. That meant role changes were denied due to a missing function, rather than the intended authorization rule.
- Migration 004 replaces the trigger function so it calls private.is_platform_admin() with an empty search path and keeps direct execution revoked from client roles.
- The security harness now asserts the exact denial message (role changes require a platform administrator) for both admin and super-admin escalation attempts, so a missing helper can no longer falsely count as a pass.

## 11. Expanded tenant-isolation test coverage

The disposable PGlite/PostgreSQL suite now runs migrations 001–004 and contains 26 RLS/security checks, including:

- Cross-workspace read and update attempts across social accounts, media assets, publishing jobs, and AI tasks
- Cross-workspace insert attempts using another tenant's workspace ID
- Owner-only subscription visibility and append-only AI credit ledger
- Recipient-scoped notifications
- Client denial for the encrypted social-token vault
- Direct-ID workspace_id reassignment attempts
- Private helper ACLs and the profile role-guard dependency on the private helper

The harness now sets request.jwt.claim.sub, matching Supabase's standard JWT subject claim consumed by auth.uid(). It still uses a local PostgreSQL harness and does not verify cryptographic JWT signatures, hosted Auth sessions, or live PostgREST requests. Seven live-auth/browser/provider integration cases remain intentionally skipped until staging credentials and provider setup are available.

## 11. RBAC boundary audit — December 2026

The current database-backed workspace role model is **Owner / Member only**:
`workspace_members.role` has a CHECK constraint allowing only `workspace_owner` and `workspace_member`. The separate `profiles.role` field is platform-level (`super_admin`, `admin`, `user`) and must not be treated as a workspace Admin or Client role.

Consequences:
- Workspace Owner and Member access is enforced by RLS and the membership triggers.
- Workspace Admin and Workspace Client are **not yet implemented as persisted workspace roles**. The UI's team panel currently describes Owner / Member invites; do not advertise four fully enforced workspace roles yet.
- Platform Admin is a separate global role and does not grant a workspace-specific client role.
- Workspace Owner controls membership and billing visibility; client-side subscription writes remain denied.

New regression coverage added in `tests/security/run.mjs`:
- A normal member cannot rewrite their membership `user_id` or move a membership row to another workspace by direct ID update.
- The final workspace owner cannot be deleted (in addition to the existing last-owner demotion test).
- The database rejects unsupported `workspace_admin` and `workspace_client` values rather than silently accepting unimplemented roles.

These tests intentionally document the current boundary; they do not claim that the four-role agency model is complete. A future migration must define the permission matrix for Owner, Admin, Member, and Client before adding those role values, then add positive and negative RLS tests for each role. In particular, an Admin must not appoint another Admin, Client access should be read/review scoped, and billing/subscription management must remain Owner-only.


## 12. Migration 005 — four-role workspace RBAC

Migration `20261207030000_workspace_four_role_rbac.sql` introduces persisted workspace roles:
- `workspace_owner`: full workspace authority, membership role assignment, and billing visibility.
- `workspace_admin`: operational administration and Member/Client management; cannot appoint, edit, or remove Owners/Admins; cannot access billing or delete the workspace.
- `workspace_member`: content and AI collaboration; no team, billing, or destructive administration.
- `workspace_client`: no internal workspace data access; reads only content explicitly assigned by an Owner/Admin and submits append-only review decisions.

The workspace roles live only in `workspace_members.role`. `profiles.role` remains platform-level and is not used for workspace authorization.

Two RLS-protected tables are added:
- `client_content_assignments`: per-client content visibility grants, managed only by Owner/Admin.
- `content_reviews`: immutable client approval / changes-requested records. A review is not a publishing command and does not itself change publishing status.

The migration replaces membership, content, brand, social-account, media, publishing-job, AI-task, credit-ledger and subscription policies to account for the Client role. Existing token-vault isolation, platform-role guard, last-owner protection and tenant boundaries are retained.

Verification: `tests/security/rbac-four-roles.mjs` exercises positive and negative permissions for all four roles using disposable PGlite PostgreSQL. Hosted Auth/JWT/PostgREST integration remains a separate pending verification; the isolated `postora-ai-rls-test` project is not production.


## 13. Migration 006 — RBAC foreign-key indexes

Supabase Database Advisor identified three missing covering indexes after migration 005. Migration `20261207040000_workspace_rbac_fk_indexes.sql` adds:
- `client_content_assignments(workspace_id, content_item_id)`
- `client_content_assignments(assigned_by)`
- `content_reviews(workspace_id, content_item_id)`

The disposable PGlite RBAC suite now applies migrations 001–006 and asserts all three indexes exist. The `social_token_vault` advisor notice for RLS enabled without client policies is intentional: the vault is deliberately service-role-only. Unused-index notices on the empty test project are informational and must be re-evaluated with representative production-like data.


## 14. Migration 007 — membership is the sole workspace authority

A review of the legacy `workspaces.owner_id` fallback found that a former Owner could retain Owner privileges after their `workspace_members.role` changed, because authorization still consulted the legacy owner_id column.

Migration `20261207050000_workspace_membership_authority.sql` closes that inconsistency:
- Backfills or repairs the initial Owner membership for every existing workspace.
- Redefines private membership/Owner/Admin helpers to consult only `workspace_members`.
- Adds an AFTER INSERT trigger that automatically creates the Owner membership for every newly created workspace.
- Keeps `workspaces.owner_id` as creator/legacy metadata, not an authorization grant.

The PGlite RBAC suite now tests both Owner demotion with a second Owner present and automatic Owner membership creation for a new workspace. This prevents stale owner_id metadata from retaining privileges.


## 15. Workspace invitation API and Settings UI

`supabase/functions/workspace-invite/index.ts` implements the invitation flow:
- Requires a valid Supabase JWT (`verify_jwt=true`) and independently resolves the caller with `auth.getUser()`.
- Checks the caller's persisted workspace membership before inviting.
- Allows Owner to assign any of the four roles; Admin can invite only Member/Client.
- Uses the service-role client only for Auth email invitation. The actual `workspace_members` INSERT is made with the caller's JWT, so the database RLS policy re-checks authorization instead of bypassing it.
- Uses a configurable CORS allowlist and invite redirect URL.

Workspace Settings now reads the signed-in user's real memberships, loads the team roster under RLS, and exposes role changes/removal only where the current Owner/Admin permissions allow. Demo mode no longer displays fabricated team members as real accounts.

The function is deployed only to the isolated `postora-ai-rls-test` Supabase project for validation. The Cloudflare Preview app still requires its own Supabase URL/public key and the corresponding function deployment before browser-based invitation flows can run end-to-end.
