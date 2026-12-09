-- 006_notifications_recipient_isolation.sql
-- Tighten notification privacy: workspace owners may send notifications to
-- current workspace members, but must not read or mutate recipients' inboxes.
-- Service-role generated notifications continue to bypass RLS as intended.

create or replace function public.is_workspace_user(ws uuid, target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_user is not null and (
    exists (
      select 1
      from public.workspace_members m
      where m.workspace_id = ws
        and m.user_id = target_user
    )
    or exists (
      select 1
      from public.workspaces w
      where w.id = ws
        and w.owner_id = target_user
    )
  );
$$;

revoke all on function public.is_workspace_user(uuid, uuid) from public, anon;
grant execute on function public.is_workspace_user(uuid, uuid) to authenticated;

drop policy if exists notifications_workspace on public.notifications;
drop policy if exists notifications_select on public.notifications;
drop policy if exists notifications_insert on public.notifications;
drop policy if exists notifications_update on public.notifications;
drop policy if exists notifications_delete on public.notifications;

-- Each user can read only their own notifications, and only while they still
-- belong to the workspace. Workspace ownership does not grant inbox visibility.
create policy notifications_select on public.notifications
  for select
  using (
    user_id = auth.uid()
    and public.is_workspace_member(workspace_id)
  );

-- Owners may issue notifications only to a real member/owner of that workspace.
-- Automated system notifications should use the service role.
create policy notifications_insert on public.notifications
  for insert
  with check (
    public.is_workspace_owner(workspace_id)
    and public.is_workspace_user(workspace_id, user_id)
  );

-- Recipients may mark their own notifications read; no owner override.
create policy notifications_update on public.notifications
  for update
  using (
    user_id = auth.uid()
    and public.is_workspace_member(workspace_id)
  )
  with check (
    user_id = auth.uid()
    and public.is_workspace_member(workspace_id)
  );

create policy notifications_delete on public.notifications
  for delete
  using (
    user_id = auth.uid()
    and public.is_workspace_member(workspace_id)
  );

create index if not exists idx_notifications_recipient_workspace_created
  on public.notifications (user_id, workspace_id, created_at desc);
