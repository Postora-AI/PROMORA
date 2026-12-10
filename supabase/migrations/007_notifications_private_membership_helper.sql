-- 007_notifications_private_membership_helper.sql
-- Use the non-exposed private membership helper for notification RLS.
-- Keep the public helper only when other existing policies still depend on it.

create schema if not exists private;

create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = ws
      and user_id = auth.uid()
  ) or exists (
    select 1
    from public.workspaces
    where id = ws
      and owner_id = auth.uid()
  );
$$;

grant usage on schema private to authenticated, service_role;
revoke all on function private.is_workspace_member(uuid) from public, anon;
grant execute on function private.is_workspace_member(uuid) to authenticated, service_role;

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select
  using (
    user_id = auth.uid()
    and private.is_workspace_member(workspace_id)
  );

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update
  using (
    user_id = auth.uid()
    and private.is_workspace_member(workspace_id)
  )
  with check (
    user_id = auth.uid()
    and private.is_workspace_member(workspace_id)
  );

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete
  using (
    user_id = auth.uid()
    and private.is_workspace_member(workspace_id)
  );

-- On databases where no remaining policy depends on the old public helper,
-- remove it. Otherwise only strip anonymous execution; existing policies keep
-- their established authenticated behavior until separately migrated.
do $migration$
begin
  if to_regprocedure('public.is_workspace_member(uuid)') is not null then
    if not exists (
      select 1
      from pg_depend
      where refclassid = 'pg_proc'::regclass
        and refobjid = 'public.is_workspace_member(uuid)'::regprocedure
    ) then
      execute 'drop function public.is_workspace_member(uuid)';
    else
      revoke all on function public.is_workspace_member(uuid) from anon;
    end if;
  end if;
end
$migration$;
