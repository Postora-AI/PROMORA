-- 008_notifications_rls_initplan_optimization.sql
-- Avoid per-row auth.uid() evaluation in notification RLS policies.
-- This is a source-only migration candidate; do not apply to hosted Staging
-- until reviewed and explicitly scheduled.

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select
  using (
    user_id = (select auth.uid())
    and private.is_workspace_member(workspace_id)
  );

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update
  using (
    user_id = (select auth.uid())
    and private.is_workspace_member(workspace_id)
  )
  with check (
    user_id = (select auth.uid())
    and private.is_workspace_member(workspace_id)
  );

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete
  using (
    user_id = (select auth.uid())
    and private.is_workspace_member(workspace_id)
  );
