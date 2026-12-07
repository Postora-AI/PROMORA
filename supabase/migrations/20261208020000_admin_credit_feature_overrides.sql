-- PROMORA: platform-admin managed workspace credits and feature entitlements.
-- Admin overrides are server-enforced, workspace-scoped, and audit-friendly.
alter table public.ai_credit_transactions
  add column if not exists usage_amount integer;

create table if not exists public.workspace_entitlements (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  unlimited_credits boolean not null default false,
  feature_overrides jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint workspace_entitlements_feature_overrides_object
    check (jsonb_typeof(feature_overrides) = 'object')
);

alter table public.workspace_entitlements enable row level security;
revoke all on public.workspace_entitlements from anon;
grant select on public.workspace_entitlements to authenticated;
drop policy if exists workspace_entitlements_member_read on public.workspace_entitlements;
create policy workspace_entitlements_member_read
  on public.workspace_entitlements for select to authenticated
  using (
    exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspace_entitlements.workspace_id
        and m.user_id = (select auth.uid())
        and m.role in ('workspace_owner','workspace_admin','workspace_member','workspace_client')
    )
    or (select private.is_platform_admin())
  );

create or replace function private.consume_workspace_ai_credits(
  p_workspace_id uuid,
  p_amount integer,
  p_request_id uuid,
  p_reason text default 'ai_generation'
)
returns table(transaction_id uuid, balance_after integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  current_balance bigint;
  existing_id uuid;
  existing_delta integer;
  existing_usage integer;
  existing_balance integer;
  unlimited boolean := false;
  new_id uuid;
  charged_delta integer;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_request_id is null then
    raise exception 'workspace_and_request_id_required' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 10000 then
    raise exception 'invalid_credit_amount' using errcode = '22023';
  end if;

  select m.role into actor_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
  if actor_role is null or actor_role not in ('workspace_owner','workspace_admin','workspace_member') then
    raise exception 'workspace_ai_permission_denied' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text, 0));

  select m.role into actor_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
  if actor_role is null or actor_role not in ('workspace_owner','workspace_admin','workspace_member') then
    raise exception 'workspace_ai_permission_denied' using errcode = '42501';
  end if;

  select coalesce(e.unlimited_credits, false) into unlimited
  from public.workspace_entitlements e where e.workspace_id = p_workspace_id;

  select coalesce(sum(t.delta), 0) into current_balance
  from public.ai_credit_transactions t where t.workspace_id = p_workspace_id;

  select t.id, t.delta, t.usage_amount, t.balance_after
    into existing_id, existing_delta, existing_usage, existing_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id and t.request_id = p_request_id;
  if existing_id is not null then
    if coalesce(existing_usage, -existing_delta) <> p_amount then
      raise exception 'idempotency_key_reused_with_different_amount' using errcode = '22023';
    end if;
    return query select existing_id, existing_balance;
    return;
  end if;

  if not unlimited and current_balance < p_amount then
    raise exception 'insufficient_ai_credits' using errcode = 'P0001';
  end if;
  charged_delta := case when unlimited then 0 else -p_amount end;
  insert into public.ai_credit_transactions (
    workspace_id, delta, reason, balance_after, request_id, usage_amount
  ) values (
    p_workspace_id, charged_delta,
    left(case when unlimited then 'unlimited_usage:' else '' end ||
      coalesce(nullif(trim(p_reason), ''), 'ai_generation'), 120),
    current_balance::integer, p_request_id, p_amount
  ) returning id into new_id;

  return query select new_id, current_balance::integer;
end;
$$;

revoke all on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) from public, anon;
grant usage on schema private to authenticated, service_role;
grant execute on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated;

create or replace function public.admin_adjust_workspace_credits(
  p_workspace_id uuid,
  p_delta integer,
  p_reason text default 'admin_adjustment'
)
returns table(new_balance integer, transaction_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance bigint;
  v_id uuid;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_delta is null or p_delta = 0 then
    raise exception 'workspace_and_nonzero_delta_required' using errcode = '22023';
  end if;
  if abs(p_delta::bigint) > 2000000000 then
    raise exception 'credit_adjustment_out_of_range' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text, 0));
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;
  select coalesce(sum(t.delta), 0) into v_balance
  from public.ai_credit_transactions t where t.workspace_id = p_workspace_id;
  if v_balance + p_delta < 0 then
    raise exception 'credit_balance_cannot_be_negative' using errcode = '22023';
  end if;
  insert into public.ai_credit_transactions(workspace_id,delta,reason,balance_after)
  values (p_workspace_id,p_delta,left('admin:' || coalesce(nullif(trim(p_reason),''),'adjustment'),120),(v_balance+p_delta)::integer)
  returning id into v_id;
  return query select (v_balance+p_delta)::integer, v_id;
end;
$$;

create or replace function public.admin_set_workspace_entitlements(
  p_workspace_id uuid,
  p_unlimited_credits boolean,
  p_feature_overrides jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_unlimited_credits is null
    or p_feature_overrides is null or jsonb_typeof(p_feature_overrides) <> 'object'
    or exists (select 1 from jsonb_each(p_feature_overrides) e where jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'invalid_entitlement_payload' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;
  insert into public.workspace_entitlements(workspace_id,unlimited_credits,feature_overrides,updated_by,updated_at)
  values (p_workspace_id,p_unlimited_credits,p_feature_overrides,(select auth.uid()),now())
  on conflict (workspace_id) do update
    set unlimited_credits = excluded.unlimited_credits,
        feature_overrides = excluded.feature_overrides,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
end;
$$;

create or replace function public.get_workspace_entitlements(p_workspace_id uuid)
returns table(unlimited_credits boolean, feature_overrides jsonb)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  ) and not (select private.is_platform_admin()) then
    raise exception 'workspace_access_denied' using errcode = '42501';
  end if;
  return query
  select coalesce(e.unlimited_credits,false),coalesce(e.feature_overrides,'{}'::jsonb)
  from (select p_workspace_id as workspace_id) w
  left join public.workspace_entitlements e on e.workspace_id=w.workspace_id;
end;
$$;

revoke all on function public.admin_adjust_workspace_credits(uuid,integer,text) from public,anon,authenticated;
revoke all on function public.admin_set_workspace_entitlements(uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.admin_adjust_workspace_credits(uuid,integer,text) to authenticated;
grant execute on function public.admin_set_workspace_entitlements(uuid,boolean,jsonb) to authenticated;
revoke all on function public.get_workspace_entitlements(uuid) from public,anon;
grant execute on function public.get_workspace_entitlements(uuid) to authenticated;

comment on table public.workspace_entitlements is
  'Platform-admin overrides for workspace AI credits and feature access. Only platform-admin RPCs may write.';


create or replace function private.workspace_feature_enabled(
  p_workspace_id uuid,
  p_feature_key text,
  p_plan_default boolean default false
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (e.feature_overrides ->> p_feature_key)::boolean
     from public.workspace_entitlements e
     where e.workspace_id = p_workspace_id
       and e.feature_overrides ? p_feature_key),
    p_plan_default
  );
$$;
revoke all on function private.workspace_feature_enabled(uuid,text,boolean) from public,anon,authenticated;
grant execute on function private.workspace_feature_enabled(uuid,text,boolean) to service_role;

create or replace function public.admin_get_workspace_entitlement_summary(p_workspace_id uuid)
returns table(
  credit_balance bigint,
  unlimited_credits boolean,
  feature_overrides jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;
  return query
  select
    coalesce((select sum(t.delta)::bigint from public.ai_credit_transactions t where t.workspace_id=p_workspace_id),0),
    coalesce(e.unlimited_credits,false),
    coalesce(e.feature_overrides,'{}'::jsonb)
  from (select p_workspace_id as workspace_id) w
  left join public.workspace_entitlements e on e.workspace_id=w.workspace_id;
end;
$$;
revoke all on function public.admin_get_workspace_entitlement_summary(uuid) from public,anon,authenticated;
grant execute on function public.admin_get_workspace_entitlement_summary(uuid) to authenticated;
