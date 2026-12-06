-- PROMORA migration 003 — RLS helper isolation and query-plan hardening
-- Move SECURITY DEFINER authorization helpers out of the exposed public schema.
-- Preserve the policy model from migration 002 while preventing anon RPC access.
-- Also apply Supabase's recommended initPlan pattern and index remaining FKs.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  ) or exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select auth.uid())
  );
$$;

create or replace function private.is_workspace_owner(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role = 'workspace_owner'
  ) or exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select auth.uid())
  );
$$;

create or replace function private.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('super_admin', 'admin')
  );
$$;

revoke all on function private.is_workspace_member(uuid) from public, anon;
revoke all on function private.is_workspace_owner(uuid) from public, anon;
revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.is_workspace_owner(uuid) to authenticated;
grant execute on function private.is_platform_admin() to authenticated;

-- Replace all policies that call public helpers or evaluate auth.uid per row.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using ((id = (select auth.uid())) or (select private.is_platform_admin()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using ((id = (select auth.uid())) or (select private.is_platform_admin()))
  with check ((id = (select auth.uid())) or (select private.is_platform_admin()));
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete using ((id = (select auth.uid())) or (select private.is_platform_admin()));

drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces
  for select using ((select private.is_workspace_member(id)) or (select private.is_platform_admin()));
drop policy if exists workspaces_insert on public.workspaces;
create policy workspaces_insert on public.workspaces
  for insert with check (owner_id = (select auth.uid()));
drop policy if exists workspaces_update on public.workspaces;
create policy workspaces_update on public.workspaces
  for update using ((select private.is_workspace_owner(id)))
  with check ((select private.is_workspace_owner(id)));
drop policy if exists workspaces_delete on public.workspaces;
create policy workspaces_delete on public.workspaces
  for delete using ((select private.is_workspace_owner(id)));

drop policy if exists workspace_members_select on public.workspace_members;
create policy workspace_members_select on public.workspace_members
  for select using (
    (select private.is_workspace_member(workspace_id))
    or user_id = (select auth.uid())
    or (select private.is_platform_admin())
  );
drop policy if exists workspace_members_insert on public.workspace_members;
create policy workspace_members_insert on public.workspace_members
  for insert with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists workspace_members_update on public.workspace_members;
create policy workspace_members_update on public.workspace_members
  for update using ((select private.is_workspace_owner(workspace_id)))
  with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists workspace_members_delete on public.workspace_members;
create policy workspace_members_delete on public.workspace_members
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists brand_profiles_select on public.brand_profiles;
create policy brand_profiles_select on public.brand_profiles
  for select using ((select private.is_workspace_member(workspace_id)));
drop policy if exists brand_profiles_insert on public.brand_profiles;
create policy brand_profiles_insert on public.brand_profiles
  for insert with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists brand_profiles_update on public.brand_profiles;
create policy brand_profiles_update on public.brand_profiles
  for update using ((select private.is_workspace_owner(workspace_id)))
  with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists brand_profiles_delete on public.brand_profiles;
create policy brand_profiles_delete on public.brand_profiles
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists social_accounts_select on public.social_accounts;
create policy social_accounts_select on public.social_accounts
  for select using ((select private.is_workspace_member(workspace_id)));
drop policy if exists social_accounts_insert on public.social_accounts;
create policy social_accounts_insert on public.social_accounts
  for insert with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists social_accounts_update on public.social_accounts;
create policy social_accounts_update on public.social_accounts
  for update using ((select private.is_workspace_owner(workspace_id)))
  with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists social_accounts_delete on public.social_accounts;
create policy social_accounts_delete on public.social_accounts
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists content_items_select on public.content_items;
create policy content_items_select on public.content_items
  for select using ((select private.is_workspace_member(workspace_id)));
drop policy if exists content_items_insert on public.content_items;
create policy content_items_insert on public.content_items
  for insert with check ((select private.is_workspace_member(workspace_id)));
drop policy if exists content_items_update on public.content_items;
create policy content_items_update on public.content_items
  for update using ((select private.is_workspace_member(workspace_id)))
  with check ((select private.is_workspace_member(workspace_id)));
drop policy if exists content_items_delete on public.content_items;
create policy content_items_delete on public.content_items
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists media_assets_select on public.media_assets;
create policy media_assets_select on public.media_assets
  for select using ((select private.is_workspace_member(workspace_id)));
drop policy if exists media_assets_insert on public.media_assets;
create policy media_assets_insert on public.media_assets
  for insert with check ((select private.is_workspace_member(workspace_id)));
drop policy if exists media_assets_update on public.media_assets;
create policy media_assets_update on public.media_assets
  for update using ((select private.is_workspace_member(workspace_id)))
  with check ((select private.is_workspace_member(workspace_id)));
drop policy if exists media_assets_delete on public.media_assets;
create policy media_assets_delete on public.media_assets
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists publishing_jobs_select on public.publishing_jobs;
create policy publishing_jobs_select on public.publishing_jobs
  for select using ((select private.is_workspace_member(workspace_id)));
drop policy if exists publishing_jobs_insert on public.publishing_jobs;
create policy publishing_jobs_insert on public.publishing_jobs
  for insert with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists publishing_jobs_update on public.publishing_jobs;
create policy publishing_jobs_update on public.publishing_jobs
  for update using ((select private.is_workspace_owner(workspace_id)))
  with check ((select private.is_workspace_owner(workspace_id)));
drop policy if exists publishing_jobs_delete on public.publishing_jobs;
create policy publishing_jobs_delete on public.publishing_jobs
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists ai_tasks_select on public.ai_tasks;
create policy ai_tasks_select on public.ai_tasks
  for select using ((select private.is_workspace_member(workspace_id)));
drop policy if exists ai_tasks_insert on public.ai_tasks;
create policy ai_tasks_insert on public.ai_tasks
  for insert with check ((select private.is_workspace_member(workspace_id)));
drop policy if exists ai_tasks_update on public.ai_tasks;
create policy ai_tasks_update on public.ai_tasks
  for update using ((select private.is_workspace_member(workspace_id)))
  with check ((select private.is_workspace_member(workspace_id)));
drop policy if exists ai_tasks_delete on public.ai_tasks;
create policy ai_tasks_delete on public.ai_tasks
  for delete using ((select private.is_workspace_owner(workspace_id)));

drop policy if exists ai_credit_transactions_select on public.ai_credit_transactions;
create policy ai_credit_transactions_select on public.ai_credit_transactions
  for select using ((select private.is_workspace_member(workspace_id)));

drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select using (
    (select private.is_workspace_owner(workspace_id))
    or (select private.is_platform_admin())
  );

drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert with check ((select private.is_workspace_owner(workspace_id)));

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select using (
    user_id = (select auth.uid())
    or (select private.is_workspace_owner(workspace_id))
  );
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete using (
    user_id = (select auth.uid())
    or (select private.is_workspace_owner(workspace_id))
  );

drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs
  for select using ((select private.is_platform_admin()));

-- Remove exposed helper RPCs only after all policies have been migrated.
drop function if exists public.is_workspace_member(uuid);
drop function if exists public.is_workspace_owner(uuid);
drop function if exists public.is_platform_admin();

-- Complete indexes for foreign keys not covered by migration 002.
create index if not exists idx_audit_logs_actor on public.audit_logs(actor_id);
create index if not exists idx_audit_logs_workspace on public.audit_logs(workspace_id);
create index if not exists idx_content_items_media_asset on public.content_items(media_asset_id);
create index if not exists idx_publishing_jobs_content on public.publishing_jobs(content_id);
create index if not exists idx_publishing_jobs_social_account on public.publishing_jobs(social_account_id);
create index if not exists idx_workspaces_owner on public.workspaces(owner_id);

comment on schema private is 'Internal authorization helpers; do not add this schema to Supabase exposed API schemas.';
comment on table public.social_token_vault is 'RLS enabled with no client policies or grants by design; server/service-role only.';
