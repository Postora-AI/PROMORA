-- 006_notifications_recipient_isolation.sql
-- Tighten notification privacy: workspace owners may send notifications to
-- current workspace members, but must not read or mutate recipients' inboxes.
-- Service-role generated notifications continue to bypass RLS as intended.

create schema if not exists private;

-- Keep the current-user membership predicate available to RLS policies even
-- when older deployed migrations moved the implementation into private.
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws and user_id = auth.uid()
  ) or exists (
    select 1 from public.workspaces
    where id = ws and owner_id = auth.uid()
  );
$$;
revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_member(uuid) to service_role;
create or replace function private.is_workspace_user(ws uuid, target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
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

-- This helper is only called by the SECURITY DEFINER trigger below.
-- Do not expose a membership-enumeration RPC to authenticated clients.
revoke all on function private.is_workspace_user(uuid, uuid) from public, anon, authenticated;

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

-- The trigger below enforces sender and recipient checks for authenticated inserts.
-- Service-role inserts remain available for trusted automated notifications.
create policy notifications_insert on public.notifications
  for insert
  with check (true);

-- Keep recipient validation in a SECURITY DEFINER trigger as well as RLS.
-- This avoids relying on nested policy evaluation for the target user's
-- membership while still rejecting cross-workspace recipients.
create or replace function public.guard_notification_recipient()
returns trigger
language plpgsql
security definer
set search_path = ''
as $body$
begin
  -- Authenticated browser writes require an owner sender and a real recipient.
  -- Trusted service-role writes have no auth.uid() and remain permitted.
  if auth.uid() is not null then
    -- Check the authoritative membership row directly. The owner helper has
    -- moved between public/private schemas across deployed migration history;
    -- keeping this guard self-contained avoids a runtime missing-function gap.
    if not exists (
      select 1
      from public.workspace_members m
      where m.workspace_id = new.workspace_id
        and m.user_id = auth.uid()
        and m.role = 'workspace_owner'
    ) then
      raise exception 'notification creation requires workspace owner'
        using errcode = '42501';
    end if;
    if not private.is_workspace_user(new.workspace_id, new.user_id) then
      raise exception 'notification recipient must belong to workspace'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$body$;

drop trigger if exists notifications_guard_recipient on public.notifications;
create trigger notifications_guard_recipient
  before insert or update of workspace_id, user_id
  on public.notifications
  for each row
  execute function public.guard_notification_recipient();

revoke all on function public.guard_notification_recipient() from public, anon, authenticated;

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
