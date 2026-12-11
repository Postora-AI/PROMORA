-- Prevent authenticated workspace members from spoofing AI task ownership.
alter policy ai_tasks_insert on public.ai_tasks
  with check (
    (select private.is_workspace_member(ai_tasks.workspace_id))
    and not (select private.is_workspace_client(ai_tasks.workspace_id))
    and (ai_tasks.actor_id is null or ai_tasks.actor_id = (select auth.uid()))
  );

alter policy ai_tasks_update on public.ai_tasks
  using (
    (select private.is_workspace_member(ai_tasks.workspace_id))
    and not (select private.is_workspace_client(ai_tasks.workspace_id))
    and (ai_tasks.actor_id is null or ai_tasks.actor_id = (select auth.uid()))
  )
  with check (
    (select private.is_workspace_member(ai_tasks.workspace_id))
    and not (select private.is_workspace_client(ai_tasks.workspace_id))
    and (ai_tasks.actor_id is null or ai_tasks.actor_id = (select auth.uid()))
  );
