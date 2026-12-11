drop policy if exists ai_credit_transactions_select on public.ai_credit_transactions;
create policy ai_credit_transactions_select on public.ai_credit_transactions
for select to authenticated
using (
  (select private.is_platform_admin())
  or (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
    and (subject_user_id is null or subject_user_id = (select auth.uid()))
  )
);