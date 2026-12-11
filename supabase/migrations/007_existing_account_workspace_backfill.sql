-- 007_existing_account_workspace_backfill.sql
-- Backfill pre-existing accounts without changing existing membership, role, or billing data.

insert into public.workspace_members (workspace_id, user_id, role)
select w.id, w.owner_id, 'workspace_owner'
from public.workspaces w
where not exists (
  select 1 from public.workspace_members m
  where m.workspace_id = w.id and m.user_id = w.owner_id
)
on conflict (workspace_id, user_id) do nothing;

-- Restore missing profile rows from the trusted auth.users source.
insert into public.profiles (id, email, full_name, role)
select u.id, u.email, nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), 'user'
from auth.users u
on conflict (id) do nothing;

-- Give accounts with no existing workspace membership/ownership one free starter workspace.
with accounts_without_workspace as (
  select p.id as user_id,
         coalesce(
           nullif(btrim(p.full_name), '') || ' Workspace',
           nullif(split_part(coalesce(nullif(p.email, ''), ''), '@', 1), '') || ' Workspace',
           'Personal Workspace'
         ) as workspace_name
  from public.profiles p
  join auth.users u on u.id = p.id
  where not exists (select 1 from public.workspace_members m where m.user_id = p.id)
    and not exists (select 1 from public.workspaces w where w.owner_id = p.id)
),
created_workspaces as (
  insert into public.workspaces (name, owner_id, plan)
  select a.workspace_name, a.user_id, 'free'
  from accounts_without_workspace a
  returning id, owner_id
)
insert into public.workspace_members (workspace_id, user_id, role)
select w.id, w.owner_id, 'workspace_owner'
from created_workspaces w
on conflict (workspace_id, user_id) do nothing;
