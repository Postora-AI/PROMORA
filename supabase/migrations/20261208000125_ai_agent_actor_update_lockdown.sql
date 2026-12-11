-- Require actor ownership for task updates. Legacy actorless rows remain readable
-- to workspace members but cannot be modified through the authenticated Data API.
alter policy ai_tasks_update on public.ai_tasks
  using (
    (select private.is_workspace_member(ai_tasks.workspace_id))
    and not (select private.is_workspace_client(ai_tasks.workspace_id))
    and ai_tasks.actor_id = (select auth.uid())
  )
  with check (
    (select private.is_workspace_member(ai_tasks.workspace_id))
    and not (select private.is_workspace_client(ai_tasks.workspace_id))
    and ai_tasks.actor_id = (select auth.uid())
  );
