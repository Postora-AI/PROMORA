-- PROMORA migration 002 — P0 security hardening (forward-only corrective migration)
-- Fixes audit findings V-01..V-06, V-10, V-11 from SECURITY_VULNERABILITY_REPORT.md.
-- Preserves 001 history and existing data. Idempotent where practical.
-- DO NOT apply to production until the security test suite (tests/security/) passes
-- against a disposable database and the changes are independently reviewed.

-- ============================================================
-- Helpers
-- ============================================================

-- Owner = membership with role workspace_owner OR legacy workspaces.owner_id.
create or replace function public.is_workspace_owner(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role = 'workspace_owner')
      or exists (select 1 from public.workspaces w
                 where w.id = ws and w.owner_id = auth.uid());
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_platform_admin() from public;
revoke all on function public.is_workspace_owner(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;

-- ============================================================
-- V-06: trusted server-side profile bootstrap on signup
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    'user'  -- fixed default; never taken from client input
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Backfill profiles for users who signed up before this trigger existed.
insert into public.profiles (id, email, full_name, role)
select u.id, u.email, nullif(u.raw_user_meta_data ->> 'full_name', ''), 'user'
from auth.users u
on conflict (id) do nothing;

-- ============================================================
-- V-01: profile role protection (trigger is defense-in-depth;
-- column-level REVOKE below is the primary control)
-- ============================================================
create or replace function public.prevent_profile_role_escalation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_platform_admin() then
    raise exception 'role changes require a platform administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_role_escalation on public.profiles;
create trigger profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

revoke all on function public.prevent_profile_role_escalation() from public, anon, authenticated;

-- Profiles policies: SELECT/UPDATE own or admin; NO client INSERT (bootstrap
-- trigger only); DELETE own or admin.
drop policy if exists profiles_own on public.profiles;
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;
create policy profiles_select on public.profiles
  for select using (id = auth.uid() or public.is_platform_admin());
create policy profiles_update on public.profiles
  for update using (id = auth.uid() or public.is_platform_admin())
  with check (id = auth.uid() or public.is_platform_admin());
create policy profiles_delete on public.profiles
  for delete using (id = auth.uid() or public.is_platform_admin());

-- ============================================================
-- V-03: last-owner protection on workspace_members
-- ============================================================
create or replace function public.guard_last_workspace_owner()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  remaining int;
begin
  if tg_op = 'DELETE' and old.role = 'workspace_owner' then
    select count(*) into remaining from public.workspace_members
      where workspace_id = old.workspace_id and role = 'workspace_owner';
    if remaining <= 1 then
      raise exception 'cannot remove the last workspace owner' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.role = 'workspace_owner' and new.role is distinct from 'workspace_owner' then
    select count(*) into remaining from public.workspace_members
      where workspace_id = old.workspace_id and role = 'workspace_owner';
    if remaining <= 1 then
      raise exception 'cannot demote the last workspace owner' using errcode = '42501';
    end if;
    return new;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists workspace_members_guard_last_owner on public.workspace_members;
create trigger workspace_members_guard_last_owner
  before delete or update on public.workspace_members
  for each row execute function public.guard_last_workspace_owner();

revoke all on function public.guard_last_workspace_owner() from public, anon, authenticated;

-- ============================================================
-- V-02: workspaces — per-command policies, owner-only mutation
-- ============================================================
drop policy if exists workspaces_member on public.workspaces;
drop policy if exists workspaces_admin_read on public.workspaces;
drop policy if exists workspaces_select on public.workspaces;
drop policy if exists workspaces_insert on public.workspaces;
drop policy if exists workspaces_update on public.workspaces;
drop policy if exists workspaces_delete on public.workspaces;
create policy workspaces_select on public.workspaces
  for select using (public.is_workspace_member(id) or public.is_platform_admin());
create policy workspaces_insert on public.workspaces
  for insert with check (owner_id = auth.uid());
create policy workspaces_update on public.workspaces
  for update using (public.is_workspace_owner(id))
  with check (public.is_workspace_owner(id));
create policy workspaces_delete on public.workspaces
  for delete using (public.is_workspace_owner(id));

-- ============================================================
-- V-03: workspace_members — owners manage membership
-- ============================================================
drop policy if exists members_member on public.workspace_members;
drop policy if exists workspace_members_select on public.workspace_members;
drop policy if exists workspace_members_insert on public.workspace_members;
drop policy if exists workspace_members_update on public.workspace_members;
drop policy if exists workspace_members_delete on public.workspace_members;
create policy workspace_members_select on public.workspace_members
  for select using (
    public.is_workspace_member(workspace_id) or user_id = auth.uid() or public.is_platform_admin()
  );
create policy workspace_members_insert on public.workspace_members
  for insert with check (public.is_workspace_owner(workspace_id));
create policy workspace_members_update on public.workspace_members
  for update using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy workspace_members_delete on public.workspace_members
  for delete using (public.is_workspace_owner(workspace_id));

-- ============================================================
-- V-04: social token vault (server-only) + social_accounts lockdown
-- ============================================================
create table if not exists public.social_token_vault (
  id uuid primary key default gen_random_uuid(),
  social_account_id uuid not null unique references public.social_accounts(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  encrypted_token text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.social_token_vault enable row level security;
-- Intentionally NO policies for anon/authenticated: service_role (BYPASSRLS) only.

-- Migrate any pre-existing token_ref values into the vault, then clear them.
insert into public.social_token_vault (social_account_id, workspace_id, encrypted_token)
select id, workspace_id, token_ref from public.social_accounts
where token_ref is not null and token_ref <> ''
on conflict (social_account_id) do nothing;

update public.social_accounts set token_ref = null where token_ref is not null;

drop policy if exists social_accounts_workspace on public.social_accounts;
drop policy if exists social_accounts_select on public.social_accounts;
drop policy if exists social_accounts_insert on public.social_accounts;
drop policy if exists social_accounts_update on public.social_accounts;
drop policy if exists social_accounts_delete on public.social_accounts;
create policy social_accounts_select on public.social_accounts
  for select using (public.is_workspace_member(workspace_id));
create policy social_accounts_insert on public.social_accounts
  for insert with check (public.is_workspace_owner(workspace_id));
create policy social_accounts_update on public.social_accounts
  for update using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy social_accounts_delete on public.social_accounts
  for delete using (public.is_workspace_owner(workspace_id));

-- ============================================================
-- V-05: credit ledger append-only (service-role writes only);
-- subscriptions owner-read only (webhook/service-role writes only)
-- ============================================================
drop policy if exists ai_credit_transactions_workspace on public.ai_credit_transactions;
drop policy if exists ai_credit_transactions_select on public.ai_credit_transactions;
create policy ai_credit_transactions_select on public.ai_credit_transactions
  for select using (public.is_workspace_member(workspace_id));
-- No INSERT/UPDATE/DELETE policies => client writes denied by RLS default.

drop policy if exists subscriptions_workspace on public.subscriptions;
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select using (public.is_workspace_owner(workspace_id) or public.is_platform_admin());
-- No client write policies: plan changes only via verified payment webhooks
-- executed with the service role.

-- ============================================================
-- Remaining tenant tables: per-command policies (replaces generic loop)
-- ============================================================
-- brand_profiles: members read; owners manage.
drop policy if exists brand_profiles_workspace on public.brand_profiles;
create policy brand_profiles_select on public.brand_profiles
  for select using (public.is_workspace_member(workspace_id));
create policy brand_profiles_insert on public.brand_profiles
  for insert with check (public.is_workspace_owner(workspace_id));
create policy brand_profiles_update on public.brand_profiles
  for update using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy brand_profiles_delete on public.brand_profiles
  for delete using (public.is_workspace_owner(workspace_id));

-- content_items / media_assets / ai_tasks: members create & edit; owners delete.
drop policy if exists content_items_workspace on public.content_items;
create policy content_items_select on public.content_items
  for select using (public.is_workspace_member(workspace_id));
create policy content_items_insert on public.content_items
  for insert with check (public.is_workspace_member(workspace_id));
create policy content_items_update on public.content_items
  for update using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy content_items_delete on public.content_items
  for delete using (public.is_workspace_owner(workspace_id));

drop policy if exists media_assets_workspace on public.media_assets;
create policy media_assets_select on public.media_assets
  for select using (public.is_workspace_member(workspace_id));
create policy media_assets_insert on public.media_assets
  for insert with check (public.is_workspace_member(workspace_id));
create policy media_assets_update on public.media_assets
  for update using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy media_assets_delete on public.media_assets
  for delete using (public.is_workspace_owner(workspace_id));

drop policy if exists ai_tasks_workspace on public.ai_tasks;
create policy ai_tasks_select on public.ai_tasks
  for select using (public.is_workspace_member(workspace_id));
create policy ai_tasks_insert on public.ai_tasks
  for insert with check (public.is_workspace_member(workspace_id));
create policy ai_tasks_update on public.ai_tasks
  for update using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy ai_tasks_delete on public.ai_tasks
  for delete using (public.is_workspace_owner(workspace_id));

-- publishing_jobs: members read; owners (and the service role) manage jobs.
drop policy if exists publishing_jobs_workspace on public.publishing_jobs;
create policy publishing_jobs_select on public.publishing_jobs
  for select using (public.is_workspace_member(workspace_id));
create policy publishing_jobs_insert on public.publishing_jobs
  for insert with check (public.is_workspace_owner(workspace_id));
create policy publishing_jobs_update on public.publishing_jobs
  for update using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
create policy publishing_jobs_delete on public.publishing_jobs
  for delete using (public.is_workspace_owner(workspace_id));

-- notifications: recipients read/mark-read their own; owners may broadcast.
drop policy if exists notifications_workspace on public.notifications;
create policy notifications_select on public.notifications
  for select using (user_id = auth.uid() or public.is_workspace_owner(workspace_id));
create policy notifications_insert on public.notifications
  for insert with check (public.is_workspace_owner(workspace_id));
create policy notifications_update on public.notifications
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy notifications_delete on public.notifications
  for delete using (user_id = auth.uid() or public.is_workspace_owner(workspace_id));

-- audit_logs: keep admin-read-only pattern from 001 (idempotent recreate).
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs
  for select using (public.is_platform_admin());

-- ============================================================
-- V-10: indexes
-- ============================================================
create index if not exists idx_brand_profiles_ws on public.brand_profiles(workspace_id);
create index if not exists idx_social_accounts_ws on public.social_accounts(workspace_id);
create index if not exists idx_social_accounts_ws_platform on public.social_accounts(workspace_id, platform);
create index if not exists idx_content_items_ws on public.content_items(workspace_id);
create index if not exists idx_content_items_scheduled on public.content_items(scheduled_at) where scheduled_at is not null;
create index if not exists idx_media_assets_ws on public.media_assets(workspace_id);
create index if not exists idx_publishing_jobs_ws on public.publishing_jobs(workspace_id);
create index if not exists idx_publishing_jobs_run on public.publishing_jobs(status, run_at);
create index if not exists idx_ai_tasks_ws on public.ai_tasks(workspace_id);
create index if not exists idx_ai_tasks_ws_status on public.ai_tasks(workspace_id, status);
create index if not exists idx_credit_tx_ws on public.ai_credit_transactions(workspace_id);
create index if not exists idx_notifications_user_read on public.notifications(user_id, is_read);
create index if not exists idx_notifications_ws on public.notifications(workspace_id);
create index if not exists idx_vault_ws on public.social_token_vault(workspace_id);
create index if not exists idx_members_user on public.workspace_members(user_id);

-- ============================================================
-- V-10: updated_at triggers
-- ============================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.set_updated_at() from public, anon, authenticated;

drop trigger if exists brand_profiles_set_updated_at on public.brand_profiles;
create trigger brand_profiles_set_updated_at
  before update on public.brand_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists content_items_set_updated_at on public.content_items;
create trigger content_items_set_updated_at
  before update on public.content_items
  for each row execute function public.set_updated_at();

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists social_token_vault_set_updated_at on public.social_token_vault;
create trigger social_token_vault_set_updated_at
  before update on public.social_token_vault
  for each row execute function public.set_updated_at();

-- ============================================================
-- V-10/V-11: explicit least-privilege grants
-- (RLS still applies on top of these; service_role bypasses RLS in Supabase)
-- ============================================================
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select, update, delete on public.profiles to authenticated;
revoke update (role) on public.profiles from authenticated;

grant select, insert, update, delete on public.workspaces to authenticated;
revoke update (plan, owner_id) on public.workspaces from authenticated;

grant select, insert, update, delete on public.workspace_members to authenticated;

grant select, insert, update, delete on public.brand_profiles to authenticated;
grant select, insert, update, delete on public.content_items to authenticated;
grant select, insert, update, delete on public.media_assets to authenticated;
grant select, insert, update, delete on public.ai_tasks to authenticated;
grant select, insert, update, delete on public.publishing_jobs to authenticated;
grant select, insert, update, delete on public.notifications to authenticated;

-- Social accounts: token_ref is never client-readable/writable.
grant select (id, workspace_id, platform, external_account_id, display_name,
              token_expires_at, publishing_mode, status, created_at)
  on public.social_accounts to authenticated;
grant insert, update, delete on public.social_accounts to authenticated;
revoke insert (token_ref), update (token_ref) on public.social_accounts from authenticated;

-- Ledger & billing: read-only for clients; writes are service-role only.
grant select on public.ai_credit_transactions to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.audit_logs to authenticated;

-- Vault: no grants to anon/authenticated (defense in depth beyond RLS).
revoke all on public.social_token_vault from anon, authenticated;
