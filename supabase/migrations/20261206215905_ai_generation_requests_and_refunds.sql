-- PROMORA migration 010 — idempotent AI generation attempts and safe credit refunds
-- Request records and refunds are backend-only. No browser role can mint/refund credits.

alter table public.ai_credit_transactions
  add column if not exists reverses_transaction_id uuid
    references public.ai_credit_transactions(id) on delete restrict;

create unique index if not exists ai_credit_transactions_one_refund_per_debit_uidx
  on public.ai_credit_transactions(reverses_transaction_id)
  where reverses_transaction_id is not null;

create table if not exists public.ai_generation_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  prompt_hash text not null check (prompt_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'succeeded', 'failed')),
  result jsonb,
  credit_transaction_id uuid references public.ai_credit_transactions(id) on delete set null,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, request_id)
);

alter table public.ai_generation_requests enable row level security;
revoke all on public.ai_generation_requests from public, anon, authenticated;
grant all on public.ai_generation_requests to service_role;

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
  existing_id uuid;
  existing_balance integer;
  current_balance bigint;
  refund_id uuid;
  refund_amount integer;
begin
  if p_debit_transaction_id is null then
    raise exception 'debit_transaction_required' using errcode = '22023';
  end if;

  select t.workspace_id, t.delta
    into debit_workspace, debit_delta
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
  where t.workspace_id = debit_workspace;

  refund_amount := -debit_delta;
  if current_balance + refund_amount > 2147483647 then
    raise exception 'credit_balance_out_of_range' using errcode = '22003';
  end if;

  insert into public.ai_credit_transactions (
    workspace_id, delta, reason, balance_after, reverses_transaction_id
  ) values (
    debit_workspace,
    refund_amount,
    left(coalesce(nullif(trim(p_reason), ''), 'ai_generation_refund'), 120),
    (current_balance + refund_amount)::integer,
    p_debit_transaction_id
  )
  returning id into refund_id;

  return query select refund_id, (current_balance + refund_amount)::integer;
end;
$$;

revoke all on function public.refund_workspace_ai_credits(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_workspace_ai_credits(uuid, text) to service_role;

comment on table public.ai_generation_requests is
  'Private backend idempotency/result ledger for model generation; never exposed to browser roles.';
comment on function public.refund_workspace_ai_credits(uuid, text) is
  'Service-role-only idempotent reversal of one negative AI credit ledger transaction.';
