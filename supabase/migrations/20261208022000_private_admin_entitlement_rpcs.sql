-- Keep privileged admin implementations outside the exposed public schema.
create or replace function private.admin_adjust_workspace_credits(
  p_workspace_id uuid, p_delta integer, p_reason text default 'admin_adjustment'
)
returns table(new_balance integer, transaction_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare v_balance bigint; v_id uuid;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_delta is null or p_delta = 0
    or abs(p_delta::bigint) > 2000000000 then
    raise exception 'invalid_credit_adjustment' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text,0));
  if not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;
  select coalesce(sum(t.delta),0) into v_balance
  from public.ai_credit_transactions t where t.workspace_id=p_workspace_id;
  if v_balance+p_delta<0 then raise exception 'credit_balance_cannot_be_negative' using errcode='22023'; end if;
  insert into public.ai_credit_transactions(workspace_id,delta,reason,balance_after)
  values(p_workspace_id,p_delta,left('admin:'||coalesce(nullif(trim(p_reason),''),'adjustment'),120),(v_balance+p_delta)::integer)
  returning id into v_id;
  return query select (v_balance+p_delta)::integer,v_id;
end;
$$;

create or replace function private.admin_set_workspace_entitlements(
  p_workspace_id uuid,p_unlimited_credits boolean,p_feature_overrides jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then raise exception 'platform_admin_required' using errcode='42501'; end if;
  if p_workspace_id is null or p_unlimited_credits is null or p_feature_overrides is null
    or jsonb_typeof(p_feature_overrides)<>'object'
    or exists(select 1 from jsonb_each(p_feature_overrides) e where jsonb_typeof(e.value)<>'boolean') then
    raise exception 'invalid_entitlement_payload' using errcode='22023';
  end if;
  if not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then raise exception 'workspace_not_found' using errcode='P0002'; end if;
  insert into public.workspace_entitlements(workspace_id,unlimited_credits,feature_overrides,updated_by,updated_at)
  values(p_workspace_id,p_unlimited_credits,p_feature_overrides,(select auth.uid()),now())
  on conflict(workspace_id) do update set unlimited_credits=excluded.unlimited_credits,
    feature_overrides=excluded.feature_overrides,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
end;
$$;

create or replace function private.admin_get_workspace_entitlement_summary(p_workspace_id uuid)
returns table(credit_balance bigint,unlimited_credits boolean,feature_overrides jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then raise exception 'platform_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.workspaces w where w.id=p_workspace_id) then raise exception 'workspace_not_found' using errcode='P0002'; end if;
  return query
  select coalesce((select sum(t.delta)::bigint from public.ai_credit_transactions t where t.workspace_id=p_workspace_id),0),
    coalesce(e.unlimited_credits,false),coalesce(e.feature_overrides,'{}'::jsonb)
  from (select p_workspace_id workspace_id) w
  left join public.workspace_entitlements e on e.workspace_id=w.workspace_id;
end;
$$;

revoke all on function public.admin_adjust_workspace_credits(uuid,integer,text) from public,anon,authenticated;
revoke all on function public.admin_set_workspace_entitlements(uuid,boolean,jsonb) from public,anon,authenticated;
revoke all on function public.admin_get_workspace_entitlement_summary(uuid) from public,anon,authenticated;

grant usage on schema private to authenticated;
grant execute on function private.admin_adjust_workspace_credits(uuid,integer,text) to authenticated;
grant execute on function private.admin_set_workspace_entitlements(uuid,boolean,jsonb) to authenticated;
grant execute on function private.admin_get_workspace_entitlement_summary(uuid) to authenticated;

create or replace function public.admin_adjust_workspace_credits(p_workspace_id uuid,p_delta integer,p_reason text default 'admin_adjustment')
returns table(new_balance integer,transaction_id uuid)
language sql security invoker set search_path = ''
as $$ select * from private.admin_adjust_workspace_credits(p_workspace_id,p_delta,p_reason); $$;
create or replace function public.admin_set_workspace_entitlements(p_workspace_id uuid,p_unlimited_credits boolean,p_feature_overrides jsonb)
returns void language sql security invoker set search_path = ''
as $$ select private.admin_set_workspace_entitlements(p_workspace_id,p_unlimited_credits,p_feature_overrides); $$;
create or replace function public.admin_get_workspace_entitlement_summary(p_workspace_id uuid)
returns table(credit_balance bigint,unlimited_credits boolean,feature_overrides jsonb)
language sql security invoker set search_path = ''
as $$ select * from private.admin_get_workspace_entitlement_summary(p_workspace_id); $$;

revoke all on function public.admin_adjust_workspace_credits(uuid,integer,text) from public,anon;
revoke all on function public.admin_set_workspace_entitlements(uuid,boolean,jsonb) from public,anon;
revoke all on function public.admin_get_workspace_entitlement_summary(uuid) from public,anon;
grant execute on function public.admin_adjust_workspace_credits(uuid,integer,text) to authenticated;
grant execute on function public.admin_set_workspace_entitlements(uuid,boolean,jsonb) to authenticated;
grant execute on function public.admin_get_workspace_entitlement_summary(uuid) to authenticated;
