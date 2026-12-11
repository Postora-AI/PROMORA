-- 007_workspace_auto_provisioning.sql
-- Every Auth user receives a personal Free workspace at signup.
-- Existing workspaces are preserved; the workspace INSERT trigger creates the
-- matching workspace_owner membership atomically.
-- Display metadata is used only for a label, never for roles or entitlements.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_workspace_name text;
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    'user'
  )
  on conflict (id) do nothing;

  v_workspace_name := coalesce(
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'workspace_name', '')), 80), ''),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'company_name', '')), 80), ''),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 80), ''),
    nullif(left(split_part(coalesce(new.email, ''), '@', 1), 60), '') || ' Workspace',
    'My Workspace'
  );

  -- Preserve workspaces created by an earlier/manual onboarding path.
  if not exists (select 1 from public.workspaces w where w.owner_id = new.id) then
    insert into public.workspaces (name, owner_id, plan)
    values (v_workspace_name, new.id, 'free');
  end if;

  return new;
end;
$function$;

-- Keep one Auth signup bootstrap trigger.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger functions are not callable as client-side RPCs.
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- Backfill existing Auth users who do not yet own a workspace. Existing
-- workspace names and plans are left untouched; the workspace trigger creates
-- the owner membership for every workspace inserted here.
insert into public.profiles (id, email, full_name, role)
select u.id, u.email,
       nullif(trim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), ''),
       'user'
from auth.users u
on conflict (id) do nothing;

insert into public.workspaces (name, owner_id, plan)
select
  coalesce(
    nullif(left(trim(coalesce(u.raw_user_meta_data ->> 'workspace_name', '')), 80), ''),
    nullif(left(trim(coalesce(u.raw_user_meta_data ->> 'company_name', '')), 80), ''),
    nullif(left(trim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), 80), ''),
    nullif(left(split_part(coalesce(u.email, ''), '@', 1), 60), '') || ' Workspace',
    'My Workspace'
  ),
  u.id,
  'free'
from auth.users u
where not exists (
  select 1 from public.workspaces w where w.owner_id = u.id
);

-- Repair any pre-existing owned workspace whose owner membership row is absent
-- or has drifted. This is safe because workspaces.owner_id is the authority.
insert into public.workspace_members (workspace_id, user_id, role)
select w.id, w.owner_id, 'workspace_owner'
from public.workspaces w
on conflict (workspace_id, user_id)
do update set role = 'workspace_owner';
