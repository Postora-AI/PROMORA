-- Individual user credit ledger shares the existing idempotent transaction/refund path.
alter table public.ai_credit_transactions add column if not exists subject_user_id uuid references auth.users(id) on delete cascade;
create index if not exists ai_credit_transactions_user_balance_idx on public.ai_credit_transactions(workspace_id,subject_user_id) where subject_user_id is not null;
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
  user_balance bigint;
  use_user_balance boolean := false;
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

  select (
    coalesce((select e.unlimited_credits from public.workspace_entitlements e where e.workspace_id = p_workspace_id), false)
    or coalesce((select ue.unlimited_credits from public.user_entitlements ue where ue.user_id = (select auth.uid())), false)
  ) into unlimited;

  select coalesce(sum(t.delta), 0) into user_balance
  from public.ai_credit_transactions t where t.workspace_id = p_workspace_id and t.subject_user_id = (select auth.uid());
  select coalesce(sum(t.delta), 0) into current_balance
  from public.ai_credit_transactions t where t.workspace_id = p_workspace_id and t.subject_user_id is null;
  if not unlimited and user_balance >= p_amount then
    use_user_balance := true;
    current_balance := user_balance;
  end if;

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
    workspace_id, subject_user_id, delta, reason, balance_after, request_id, usage_amount
  ) values (
    p_workspace_id, case when use_user_balance then (select auth.uid()) else null end, charged_delta,
    left(case when unlimited then 'unlimited_usage:' else '' end ||
      coalesce(nullif(trim(p_reason), ''), 'ai_generation'), 120),
    current_balance::integer, p_request_id, p_amount
  ) returning id into new_id;

  return query select new_id, current_balance::integer;
end;
$$;
revoke all on function private.consume_workspace_ai_credits(uuid,integer,uuid,text) from public,anon;
grant execute on function private.consume_workspace_ai_credits(uuid,integer,uuid,text) to authenticated;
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
revoke all on function private.admin_adjust_workspace_credits(uuid,integer,text) from public,anon,authenticated;
grant execute on function private.admin_adjust_workspace_credits(uuid,integer,text) to authenticated;
create or replace function public.admin_adjust_workspace_credits(p_workspace_id uuid,p_delta integer,p_reason text default 'admin_adjustment')
returns table(new_balance integer,transaction_id uuid) language sql security invoker set search_path=''
as $$ select * from private.admin_adjust_workspace_credits(p_workspace_id,p_delta,p_reason); $$;
revoke all on function public.admin_adjust_workspace_credits(uuid,integer,text) from public,anon;
grant execute on function public.admin_adjust_workspace_credits(uuid,integer,text) to authenticated;
create or replace function private.admin_adjust_user_credits(p_user_id uuid,p_workspace_id uuid,p_delta integer,p_reason text default 'admin_user_adjustment')
returns table(new_balance integer,transaction_id uuid) language plpgsql security definer set search_path=''
as $$
declare v_balance bigint; v_id uuid;
begin
 if not (select private.is_platform_admin()) then raise exception 'platform_admin_required' using errcode='42501'; end if;
 if p_user_id is null or p_workspace_id is null or p_delta is null or p_delta=0 then raise exception 'user_workspace_and_nonzero_delta_required' using errcode='22023'; end if;
 if abs(p_delta::bigint)>2000000000 then raise exception 'credit_adjustment_out_of_range' using errcode='22023'; end if;
 if not exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=p_user_id) then raise exception 'user_not_in_workspace' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text || ':' || p_user_id::text,0));
 select coalesce(sum(t.delta),0) into v_balance from public.ai_credit_transactions t where t.workspace_id=p_workspace_id and t.subject_user_id=p_user_id;
 if v_balance+p_delta<0 then raise exception 'user_credit_balance_cannot_be_negative' using errcode='22023'; end if;
 insert into public.ai_credit_transactions(workspace_id,subject_user_id,delta,reason,balance_after)
 values(p_workspace_id,p_user_id,p_delta,left('admin_user:'||coalesce(nullif(trim(p_reason),''),'adjustment'),120),(v_balance+p_delta)::integer) returning id into v_id;
 insert into public.audit_logs(actor_id,actor_role,workspace_id,action,target) values(auth.uid(),'platform_admin',p_workspace_id,'user_credit_adjusted',p_user_id::text);
 return query select (v_balance+p_delta)::integer,v_id;
end; $$;
create or replace function public.admin_adjust_user_credits(p_user_id uuid,p_workspace_id uuid,p_delta integer,p_reason text default 'admin_user_adjustment')
returns table(new_balance integer,transaction_id uuid) language sql security invoker set search_path=''
as $$ select * from private.admin_adjust_user_credits(p_user_id,p_workspace_id,p_delta,p_reason); $$;
revoke all on function private.admin_adjust_user_credits(uuid,uuid,integer,text) from public,anon;
grant execute on function private.admin_adjust_user_credits(uuid,uuid,integer,text) to authenticated;
revoke all on function public.admin_adjust_user_credits(uuid,uuid,integer,text) from public,anon;
grant execute on function public.admin_adjust_user_credits(uuid,uuid,integer,text) to authenticated;
create or replace function public.refund_workspace_ai_credits(
  p_debit_transaction_id uuid,
  p_reason text default 'ai_generation_refund'
)
returns table(transaction_id uuid, balance_after integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  debit_workspace uuid;
  debit_delta integer;
  debit_user uuid;
  existing_id uuid;
  existing_balance integer;
  current_balance bigint;
  refund_id uuid;
  refund_amount integer;
begin
  if p_debit_transaction_id is null then
    raise exception 'debit_transaction_required' using errcode = '22023';
  end if;

  select t.workspace_id, t.delta, t.subject_user_id
    into debit_workspace, debit_delta, debit_user
  from public.ai_credit_transactions t
  where t.id = p_debit_transaction_id;

  if debit_workspace is null or debit_delta >= 0 then
    raise exception 'refundable_debit_not_found' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(debit_workspace::text, 0)
  );

  select t.id, t.balance_after
    into existing_id, existing_balance
  from public.ai_credit_transactions t
  where t.reverses_transaction_id = p_debit_transaction_id;

  if existing_id is not null then
    return query select existing_id, existing_balance;
    return;
  end if;

  select coalesce(sum(t.delta), 0)
    into current_balance
  from public.ai_credit_transactions t
  where t.workspace_id = debit_workspace and t.subject_user_id is not distinct from debit_user;

  refund_amount := -debit_delta;
  if current_balance + refund_amount > 2147483647 then
    raise exception 'credit_balance_out_of_range' using errcode = '22003';
  end if;

  insert into public.ai_credit_transactions (
    workspace_id, subject_user_id, delta, reason, balance_after, reverses_transaction_id
  ) values (
    debit_workspace,
    debit_user,
    refund_amount,
    left(coalesce(nullif(trim(p_reason), ''), 'ai_generation_refund'), 120),
    (current_balance + refund_amount)::integer,
    p_debit_transaction_id
  )
  returning id into refund_id;

  return query select refund_id, (current_balance + refund_amount)::integer;
end;
$$;
revoke all on function public.refund_workspace_ai_credits(uuid,text) from public,anon,authenticated;
grant execute on function public.refund_workspace_ai_credits(uuid,text) to service_role;