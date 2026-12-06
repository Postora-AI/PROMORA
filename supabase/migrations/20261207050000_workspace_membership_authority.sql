-- PROMORA migration 007 — make workspace_members the sole RBAC source of truth
-- Backfill legacy workspace owners, create owner membership on new workspaces,
-- and remove owner_id fallback from authorization helpers. owner_id remains
-- creator/legacy metadata and is no longer an authorization grant.

insert into public.workspace_members (workspace_id, user_id, role)
select w.id, w.owner_id, 'workspace_owner'
from public.workspaces w
on conflict (workspace_id, user_id)
do update set role = 'workspace_owner';

create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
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
  );
$$;

create or replace function private.is_workspace_admin(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role in ('workspace_owner', 'workspace_admin')
  );
$$;

create or replace function private.ensure_workspace_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.owner_id, 'workspace_owner')
  on conflict (workspace_id, user_id)
  do update set role = 'workspace_owner';
  return new;
end;
$$;

revoke all on function private.ensure_workspace_owner_membership() from public, anon, authenticated;
drop trigger if exists workspaces_create_owner_membership on public.workspaces;
create trigger workspaces_create_owner_membership
  after insert on public.workspaces
  for each row execute function private.ensure_workspace_owner_membership();

comment on column public.workspaces.owner_id is
  'Original workspace creator/legacy owner reference. Workspace authorization is derived only from workspace_members.role.';
comment on function private.is_workspace_member(uuid) is
  'Workspace membership check. Membership rows are the sole source of workspace authorization.';
comment on function private.is_workspace_owner(uuid) is
  'Workspace Owner check. Does not infer authority from workspaces.owner_id.';
comment on function private.is_workspace_admin(uuid) is
  'Workspace Owner/Admin check. Does not infer authority from platform profiles.role or workspaces.owner_id.';
