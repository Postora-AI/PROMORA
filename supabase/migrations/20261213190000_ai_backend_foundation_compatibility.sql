-- PROMORA AI backend compatibility for the existing 001-007 foundation.
-- Keeps ai_credit_transactions as the only credit ledger and preserves the
-- existing generation_jobs, media bucket, and feature_entitlements tables.
-- The workspace-media bucket is provisioned through the Storage API by the
-- authenticated media Edge Function, never by direct SQL writes to storage.

begin;

-- Bring the existing workspace membership table into line with the four roles
-- already used by the workspace UI. Platform-level profiles.role is untouched.
alter table public.workspace_members
  drop constraint if exists workspace_members_role_check;
alter table public.workspace_members
  add constraint workspace_members_role_check
  check (role = any (array['workspace_owner','workspace_admin','workspace_member','workspace_client']::text[]));

create or replace function public.is_workspace_client(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $func$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid()
      and m.role = 'workspace_client'
  );
$func$;
revoke all on function public.is_workspace_client(uuid) from public, anon;
grant execute on function public.is_workspace_client(uuid) to authenticated;

create or replace function public.is_workspace_admin(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $func$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid()
      and m.role = 'workspace_admin'
  );
$func$;
revoke all on function public.is_workspace_admin(uuid) from public, anon;
grant execute on function public.is_workspace_admin(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- AI Agent task persistence: extend the existing ai_tasks table.
-- ---------------------------------------------------------------------------
alter table public.ai_tasks
  add column if not exists actor_id uuid references auth.users(id) on delete set null,
  add column if not exists plan jsonb not null default '{}'::jsonb,
  add column if not exists error_code text,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists completed_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ai_tasks'::regclass
      and conname = 'ai_tasks_plan_object'
  ) then
    alter table public.ai_tasks
      add constraint ai_tasks_plan_object check (jsonb_typeof(plan) = 'object');
  end if;
end $$;

alter table public.ai_tasks drop constraint if exists ai_tasks_status_check;
alter table public.ai_tasks
  add constraint ai_tasks_status_check
  check (status = any (array['planning','running','paused','completed','needs_attention','failed']::text[]));

create index if not exists ai_tasks_actor_created_idx
  on public.ai_tasks(actor_id, created_at desc);

-- AI tasks are operational records, not client-review content. Replace
-- the foundation's member-read policy so clients cannot inspect task details.
drop policy if exists ai_tasks_select on public.ai_tasks;
create policy ai_tasks_select on public.ai_tasks
  for select using (
    public.is_workspace_member(workspace_id)
    and not public.is_workspace_client(workspace_id)
  );

-- New Agent tasks must be owned by the authenticated actor. Legacy actorless
-- tasks remain readable but cannot be changed through the browser Data API.
drop policy if exists ai_tasks_insert on public.ai_tasks;
create policy ai_tasks_insert on public.ai_tasks
  for insert with check (
    public.is_workspace_member(workspace_id)
    and not public.is_workspace_client(workspace_id)
    and actor_id = (select auth.uid())
  );

drop policy if exists ai_tasks_delete on public.ai_tasks;
create policy ai_tasks_delete on public.ai_tasks
  for delete using (
    public.is_workspace_owner(workspace_id)
    or public.is_workspace_admin(workspace_id)
  );

drop policy if exists ai_tasks_update on public.ai_tasks;
create policy ai_tasks_update on public.ai_tasks
  for update
  using (
    public.is_workspace_member(workspace_id)
    and not public.is_workspace_client(workspace_id)
    and actor_id = (select auth.uid())
  )
  with check (
    public.is_workspace_member(workspace_id)
    and not public.is_workspace_client(workspace_id)
    and actor_id = (select auth.uid())
  );

comment on column public.ai_tasks.actor_id is
  'Authenticated user who initiated the AI Agent task; null only for legacy rows.';
comment on column public.ai_tasks.plan is
  'Validated structured AI campaign plan. Generated content is persisted separately in content_items.';

-- ---------------------------------------------------------------------------
-- One idempotent debit/refund contract on the existing credit ledger.
-- ---------------------------------------------------------------------------
alter table public.ai_credit_transactions
  add column if not exists reverses_transaction_id uuid
    references public.ai_credit_transactions(id) on delete restrict;

create unique index if not exists ai_credit_transactions_one_refund_per_debit
  on public.ai_credit_transactions(reverses_transaction_id)
  where reverses_transaction_id is not null;

-- Return the actual transaction id from the existing ledger core. This is an
-- additive JSON field; existing callers that read balance_after are unchanged.
create or replace function public.apply_credit_transaction(
  p_workspace_id uuid,
  p_delta int,
  p_kind text,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance int;
  v_existing record;
  v_new_balance int;
  v_transaction_id uuid;
begin
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if not found then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;

  if p_idempotency_key is not null then
    select id, delta, kind, balance_after
      into v_existing
    from public.ai_credit_transactions
    where workspace_id = p_workspace_id
      and idempotency_key = p_idempotency_key
    limit 1;

    if found then
      if v_existing.delta <> p_delta or v_existing.kind <> p_kind then
        raise exception 'credit idempotency key reused with different debit'
          using errcode = '22023';
      end if;
      return jsonb_build_object(
        'transaction_id', v_existing.id,
        'applied', false,
        'duplicate', true,
        'balance_after', v_existing.balance_after,
        'delta', p_delta,
        'kind', p_kind
      );
    end if;
  end if;

  v_balance := public.credit_balance_of(p_workspace_id);
  v_new_balance := v_balance + p_delta;
  if v_new_balance < 0 then
    raise exception 'insufficient_ai_credits: balance % cannot absorb delta %', v_balance, p_delta
      using errcode = '53400';
  end if;

  insert into public.ai_credit_transactions
    (workspace_id, delta, reason, balance_after, kind, idempotency_key)
  values
    (p_workspace_id, p_delta, p_reason, v_new_balance, p_kind, p_idempotency_key)
  returning id into v_transaction_id;

  return jsonb_build_object(
    'transaction_id', v_transaction_id,
    'applied', true,
    'duplicate', false,
    'balance_after', v_new_balance,
    'delta', p_delta,
    'kind', p_kind
  );
end;
$$;

revoke all on function public.apply_credit_transaction(uuid, int, text, text, text)
  from public, anon, authenticated;

create or replace function public.consume_workspace_ai_credits(
  p_workspace_id uuid,
  p_amount int,
  p_request_id uuid,
  p_reason text
)
returns table(transaction_id uuid, balance_after int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if p_workspace_id is null or p_request_id is null then
    raise exception 'workspace_id and request_id are required' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be a positive whole number' using errcode = '22023';
  end if;
  if auth.uid() is not null and (not public.is_workspace_member(p_workspace_id)
     or public.is_workspace_client(p_workspace_id)) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;

  v_result := public.spend_credits(
    p_workspace_id,
    p_amount,
    coalesce(nullif(btrim(p_reason), ''), 'ai_generation'),
    p_request_id::text
  );

  return query
    select (v_result ->> 'transaction_id')::uuid,
           (v_result ->> 'balance_after')::int;
end;
$$;

revoke all on function public.consume_workspace_ai_credits(uuid, int, uuid, text)
  from public, anon;
grant execute on function public.consume_workspace_ai_credits(uuid, int, uuid, text)
  to authenticated, service_role;

-- The legacy spend_credits RPC is also directly executable by authenticated
-- workspace members. Keep its shared-ledger contract, but exclude review-only
-- clients here as well as in the AI-specific wrapper so callers cannot bypass
-- the client-role restriction by invoking the lower-level RPC directly.
create or replace function public.spend_credits(
  p_workspace_id uuid,
  p_amount int,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $spend_guard$
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be a positive whole number' using errcode = '22023';
  end if;
  if auth.uid() is not null and not public.is_platform_admin() and (
    not public.is_workspace_member(p_workspace_id)
    or public.is_workspace_client(p_workspace_id)
  ) then
    raise exception 'not an eligible workspace member' using errcode = '42501';
  end if;
  return public.apply_credit_transaction(
    p_workspace_id,
    -p_amount,
    'spend',
    coalesce(nullif(btrim(p_reason), ''), 'generation'),
    p_idempotency_key
  );
end;
$spend_guard$;
revoke all on function public.spend_credits(uuid, int, text, text) from public, anon;
grant execute on function public.spend_credits(uuid, int, text, text) to authenticated, service_role;

-- Keep the legacy public spend RPC consistent with the review-only client role.
-- A workspace_client must not be able to burn shared credits by bypassing the
-- AI-specific wrapper and invoking spend_credits directly.
create or replace function public.spend_credits(
  p_workspace_id uuid,
  p_amount int,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $spend_guard$
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be a positive whole number' using errcode = '22023';
  end if;
  if auth.uid() is not null and (
    not public.is_workspace_member(p_workspace_id)
    or public.is_workspace_client(p_workspace_id)
  ) then
    raise exception 'not authorized to spend workspace credits' using errcode = '42501';
  end if;
  return public.apply_credit_transaction(
    p_workspace_id,
    -p_amount,
    'spend',
    coalesce(nullif(btrim(p_reason), ''), 'generation'),
    p_idempotency_key
  );
end;
$spend_guard$;

create or replace function public.refund_workspace_ai_credits(
  p_debit_transaction_id uuid,
  p_reason text
)
returns table(transaction_id uuid, balance_after int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workspace_id uuid;
  v_debit_delta int;
  v_debit_kind text;
  v_existing record;
  v_new_balance int;
  v_transaction_id uuid;
  v_balance_after int;
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'refunds require the service role or a platform administrator'
      using errcode = '42501';
  end if;

  select workspace_id, delta, kind
    into v_workspace_id, v_debit_delta, v_debit_kind
  from public.ai_credit_transactions
  where id = p_debit_transaction_id
  for update;

  if not found or v_debit_kind <> 'spend' or v_debit_delta >= 0 then
    raise exception 'a valid AI debit transaction is required' using errcode = '22023';
  end if;

  perform 1 from public.workspaces where id = v_workspace_id for update;
  if not found then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;

  -- Qualify balance_after: it is also an OUT parameter of this function.
  select t.id, t.balance_after
    into v_existing
  from public.ai_credit_transactions as t
  where t.reverses_transaction_id = p_debit_transaction_id
  limit 1;

  if found then
    return query select v_existing.id, v_existing.balance_after;
    return;
  end if;

  v_new_balance := public.credit_balance_of(v_workspace_id) + (-v_debit_delta);

  insert into public.ai_credit_transactions
    (workspace_id, delta, reason, balance_after, kind, idempotency_key, reverses_transaction_id)
  values
    (v_workspace_id, -v_debit_delta,
     coalesce(nullif(btrim(p_reason), ''), 'AI generation refund'),
     v_new_balance, 'refund', 'refund:' || p_debit_transaction_id::text,
     p_debit_transaction_id)
  returning ai_credit_transactions.id, ai_credit_transactions.balance_after
    into v_transaction_id, v_balance_after;

  return query select v_transaction_id, v_balance_after;
end;
$$;

revoke all on function public.refund_workspace_ai_credits(uuid, text)
  from public, anon, authenticated;
grant execute on function public.refund_workspace_ai_credits(uuid, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Durable AI request idempotency and stale-request recovery.
-- ---------------------------------------------------------------------------
create table if not exists public.ai_generation_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  prompt_hash text not null check (char_length(prompt_hash) between 16 and 128),
  status text not null default 'pending'
    check (status in ('pending','succeeded','failed')),
  result jsonb,
  credit_transaction_id uuid references public.ai_credit_transactions(id) on delete set null,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, request_id)
);

create index if not exists ai_generation_requests_stale_idx
  on public.ai_generation_requests(status, updated_at)
  where status = 'pending';

alter table public.ai_generation_requests enable row level security;
revoke all on public.ai_generation_requests from public, anon, authenticated;
grant all on public.ai_generation_requests to service_role;

create or replace function public.recover_stale_ai_generation_request(
  p_workspace_id uuid,
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request record;
  v_debit_transaction_id uuid;
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'request recovery requires the service role or a platform administrator'
      using errcode = '42501';
  end if;

  select status, credit_transaction_id, updated_at
    into v_request
  from public.ai_generation_requests
  where workspace_id = p_workspace_id and request_id = p_request_id
  for update;

  if not found or v_request.status <> 'pending'
     or v_request.updated_at > now() - interval '10 minutes' then
    return;
  end if;

  -- Recover even if the Edge Function crashed after debit but before it could
  -- persist credit_transaction_id on the request row. The debit's idempotency
  -- key is the request UUID in the shared ledger.
  v_debit_transaction_id := v_request.credit_transaction_id;
  if v_debit_transaction_id is null then
    select id into v_debit_transaction_id
    from public.ai_credit_transactions
    where workspace_id = p_workspace_id
      and idempotency_key = p_request_id::text
      and kind = 'spend'
      and delta < 0
    order by created_at desc
    limit 1;
  end if;

  if v_debit_transaction_id is not null then
    perform * from public.refund_workspace_ai_credits(
      v_debit_transaction_id,
      'stale AI generation request recovery'
    );
  end if;

  update public.ai_generation_requests
  set status = 'failed',
      error_code = case
        when v_debit_transaction_id is null then 'stale_request_abandoned'
        else 'stale_request_refunded'
      end,
      updated_at = now()
  where workspace_id = p_workspace_id and request_id = p_request_id;
end;
$$;

revoke all on function public.recover_stale_ai_generation_request(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.recover_stale_ai_generation_request(uuid, uuid)
  to service_role;

create or replace function public.recover_stale_ai_generation_requests(
  p_workspace_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $func$
declare
  v_request_id uuid;
  v_recovered integer := 0;
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'request recovery requires the service role or a platform administrator'
      using errcode = '42501';
  end if;

  for v_request_id in
    select request_id
    from public.ai_generation_requests
    where workspace_id = p_workspace_id
      and status = 'pending'
      and updated_at <= now() - interval '10 minutes'
    order by updated_at
    limit 100
  loop
    perform public.recover_stale_ai_generation_request(p_workspace_id, v_request_id);
    v_recovered := v_recovered + 1;
  end loop;

  return v_recovered;
end;
$func$;

revoke all on function public.recover_stale_ai_generation_requests(uuid)
  from public, anon, authenticated;
grant execute on function public.recover_stale_ai_generation_requests(uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- Server-only media inspection metadata. The existing private "media" bucket
-- and its policies are intentionally untouched; workspace-media is a separate
-- private bucket used only through signed URLs issued after workspace checks.
-- ---------------------------------------------------------------------------
create table if not exists public.media_asset_inspections (
  media_id uuid primary key references public.media_assets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  expected_content_type text not null,
  expected_size_bytes bigint not null
    check (expected_size_bytes between 1 and 52428800),
  validation_status text not null default 'pending'
    check (validation_status in ('pending','validated','rejected')),
  detected_content_type text,
  actual_size_bytes bigint,
  validated_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now()
);

create index if not exists media_asset_inspections_workspace_status_idx
  on public.media_asset_inspections(workspace_id, validation_status);

alter table public.media_asset_inspections enable row level security;
revoke all on public.media_asset_inspections from public, anon, authenticated;
grant all on public.media_asset_inspections to service_role;

comment on table public.media_asset_inspections is
  'Server-only media signature and size validation. Browser roles have no direct access.';

commit;
