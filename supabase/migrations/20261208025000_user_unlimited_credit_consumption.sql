-- User-level unlimited AI credits participate in the same idempotent workspace usage ledger.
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

  select (
    coalesce((select e.unlimited_credits from public.workspace_entitlements e where e.workspace_id = p_workspace_id), false)
    or coalesce((select ue.unlimited_credits from public.user_entitlements ue where ue.user_id = (select auth.uid())), false)
  ) into unlimited;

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
grant execute on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated;