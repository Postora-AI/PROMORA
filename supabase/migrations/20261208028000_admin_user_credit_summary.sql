create or replace function private.admin_get_user_credit_balance(p_user_id uuid,p_workspace_id uuid)
returns integer language plpgsql stable security definer set search_path=''
as $$
declare v_balance bigint;
begin
 if not (select private.is_platform_admin()) then raise exception 'platform_admin_required' using errcode='42501'; end if;
 if p_user_id is null or p_workspace_id is null then raise exception 'user_and_workspace_required' using errcode='22023'; end if;
 if not exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=p_user_id) then raise exception 'user_not_in_workspace' using errcode='42501'; end if;
 select coalesce(sum(t.delta),0) into v_balance from public.ai_credit_transactions t
 where t.workspace_id=p_workspace_id and t.subject_user_id=p_user_id;
 return v_balance::integer;
end; $$;
create or replace function public.admin_get_user_credit_balance(p_user_id uuid,p_workspace_id uuid)
returns integer language sql stable security invoker set search_path=''
as $$ select private.admin_get_user_credit_balance(p_user_id,p_workspace_id); $$;
revoke all on function private.admin_get_user_credit_balance(uuid,uuid) from public,anon;
grant execute on function private.admin_get_user_credit_balance(uuid,uuid) to authenticated;
revoke all on function public.admin_get_user_credit_balance(uuid,uuid) from public,anon;
grant execute on function public.admin_get_user_credit_balance(uuid,uuid) to authenticated;