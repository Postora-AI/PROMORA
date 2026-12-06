-- PROMORA migration 008 — atomic, idempotent workspace AI credit consumption
-- The ledger remains append-only. Clients cannot generate AI; only workspace
-- Owner/Admin/Member can debit credits. Grants/refunds are service-role writes.
-- Each request_id is unique per workspace so network retries cannot double-charge.

alter table public.ai_credit_transactions
  add column if not exists request_id uuid;

create unique index if not exists ai_credit_transactions_workspace_request_uidx
  on public.ai_credit_transactions(workspace_id, request_id)
  where request_id is not null;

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
  existing_balance integer;
  new_id uuid;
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
  where m.workspace_id = p_workspace_id
    and m.user_id = (select auth.uid());

  if actor_role is null or actor_role not in ('workspace_owner', 'workspace_admin', 'workspace_member') then
    raise exception 'workspace_ai_permission_denied' using errcode = '42501';
  end if;

  -- Serialize debits for this workspace to prevent concurrent overspending.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_workspace_id::text, 0)
  );

  -- Recheck authority after waiting for the workspace lock.
  select m.role into actor_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id
    and m.user_id = (select auth.uid());

  if actor_role is null or actor_role not in ('workspace_owner', 'workspace_admin', 'workspace_member') then
    raise exception 'workspace_ai_permission_denied' using errcode = '42501';
  end if;

  -- Return the original debit on retry; reject reuse of the key for another amount.
  select t.id, t.delta, t.balance_after
    into existing_id, existing_delta, existing_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id
    and t.request_id = p_request_id;

  if existing_id is not null then
    if existing_delta <> -p_amount then
      raise exception 'idempotency_key_reused_with_different_amount' using errcode = '22023';
    end if;
    return query select existing_id, existing_balance;
    return;
  end if;

  select coalesce(sum(t.delta), 0)
    into current_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id;

  if current_balance < p_amount then
    raise exception 'insufficient_ai_credits' using errcode = 'P0001';
  end if;
  if current_balance - p_amount > 2147483647 then
    raise exception 'credit_balance_out_of_range' using errcode = '22003';
  end if;

  insert into public.ai_credit_transactions (
    workspace_id, delta, reason, balance_after, request_id
  ) values (
    p_workspace_id,
    -p_amount,
    left(coalesce(nullif(trim(p_reason), ''), 'ai_generation'), 120),
    (current_balance - p_amount)::integer,
    p_request_id
  )
  returning id into new_id;

  return query select new_id, (current_balance - p_amount)::integer;
end;
$$;

revoke all on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) from public, anon;
grant usage on schema private to service_role;
revoke all on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) from authenticated;

-- Supabase PostgREST exposes the public schema by default. Keep the actual
-- debit routine private and publish only this narrowly scoped authenticated RPC.
create or replace function public.consume_workspace_ai_credits(
  p_workspace_id uuid,
  p_amount integer,
  p_request_id uuid,
  p_reason text default 'ai_generation'
)
returns table(transaction_id uuid, balance_after integer)
language sql
security definer
set search_path = ''
as $$
  select * from private.consume_workspace_ai_credits(
    p_workspace_id, p_amount, p_request_id, p_reason
  );
$$;

revoke all on function public.consume_workspace_ai_credits(uuid, integer, uuid, text) from public, anon;
grant execute on function public.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated, service_role;

comment on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) is
  'Atomically debits workspace AI credits for Owner/Admin/Member. Requires a per-workspace idempotency UUID; Clients and non-members are denied.';
comment on column public.ai_credit_transactions.request_id is
  'Optional idempotency UUID for server-side AI credit debits; unique within a workspace.';
