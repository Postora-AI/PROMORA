create or replace function private.admin_adjust_workspace_credits(p_workspace_id uuid,p_delta integer,p_reason text default 'admin_adjustment')
returns table(new_balance integer,transaction_id uuid)
language plpgsql security definer set search_path=''
as $$
declare v_balance bigint; v_id uuid;
begin
 if not (select private.is_platform_admin()) then raise exception 'platform_admin_required' using errcode='42501'; end if;
 if p_workspace_id is null or p_delta is null or p_delta=0 or abs(p_delta::bigint)>2000000000 then raise exception 'invalid_credit_adjustment' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text,0));
 if not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then raise exception 'workspace_not_found' using errcode='P0002'; end if;
 select coalesce(sum(t.delta),0) into v_balance from public.ai_credit_transactions t where t.workspace_id=p_workspace_id and t.subject_user_id is null;
 if v_balance+p_delta<0 then raise exception 'credit_balance_cannot_be_negative' using errcode='22023'; end if;
 insert into public.ai_credit_transactions(workspace_id,subject_user_id,delta,reason,balance_after)
 values(p_workspace_id,null,p_delta,left('admin:'||coalesce(nullif(trim(p_reason),''),'adjustment'),120),(v_balance+p_delta)::integer)
 returning id into v_id;
 return query select (v_balance+p_delta)::integer,v_id;
end; $$;
revoke all on function private.admin_adjust_workspace_credits(uuid,integer,text) from public,anon;
grant execute on function private.admin_adjust_workspace_credits(uuid,integer,text) to authenticated,service_role;