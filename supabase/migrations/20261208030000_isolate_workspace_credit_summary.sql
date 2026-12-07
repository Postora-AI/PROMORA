create or replace function private.admin_get_workspace_entitlement_summary(p_workspace_id uuid)
returns table(credit_balance bigint,unlimited_credits boolean,feature_overrides jsonb)
language plpgsql stable security definer set search_path=''
as $$
begin
 if not (select private.is_platform_admin()) then raise exception 'platform_admin_required' using errcode='42501'; end if;
 if not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then raise exception 'workspace_not_found' using errcode='P0002'; end if;
 return query
 select coalesce((select sum(t.delta)::bigint from public.ai_credit_transactions t where t.workspace_id=p_workspace_id and t.subject_user_id is null),0),
        coalesce(e.unlimited_credits,false),coalesce(e.feature_overrides,'{}'::jsonb)
 from (select p_workspace_id workspace_id) w
 left join public.workspace_entitlements e on e.workspace_id=w.workspace_id;
end; $$;
revoke all on function private.admin_get_workspace_entitlement_summary(uuid) from public,anon;
grant execute on function private.admin_get_workspace_entitlement_summary(uuid) to authenticated;