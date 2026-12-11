-- ============================================================
-- PROMORA migration 003 — Admin credit control, entitlements,
-- spend/refund ledger RPCs, private media storage bucket.
-- Forward-only (001/002 preserved). Apply AFTER 002.
-- No payment/subscription changes. No live database is touched
-- by the test harness (PGlite disposable Postgres only).
-- ============================================================

-- ---------- membership helper (definer, mirrors 002 patterns) ----------
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws and user_id = auth.uid()
  ) or exists (
    select 1 from public.workspaces
    where id = ws and owner_id = auth.uid()
  );
$$;
revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_member(uuid) to service_role;

-- ---------- ledger: kind + idempotency ----------
alter table public.ai_credit_transactions
  add column if not exists kind text not null default 'adjustment'
    check (kind in ('spend', 'refund', 'admin_adjustment', 'grant', 'adjustment'));
alter table public.ai_credit_transactions
  add column if not exists idempotency_key text;
create unique index if not exists idx_credit_tx_idem
  on public.ai_credit_transactions (workspace_id, idempotency_key)
  where idempotency_key is not null;

-- ---------- admin adjustment audit table ----------
create table if not exists public.credit_adjustments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  admin_id uuid references public.profiles(id) on delete set null,
  delta int not null check (delta <> 0),
  balance_after int not null check (balance_after >= 0),
  reason text not null check (char_length(btrim(reason)) >= 3),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (admin_id, idempotency_key)
);
alter table public.credit_adjustments enable row level security;
drop policy if exists credit_adjustments_admin_read on public.credit_adjustments;
create policy credit_adjustments_admin_read on public.credit_adjustments
  for select using (public.is_platform_admin());
revoke all on public.credit_adjustments from public, anon, authenticated;
grant select on public.credit_adjustments to authenticated;
grant select, insert, update, delete on public.credit_adjustments to service_role;

-- ---------- per-workspace feature entitlements ----------
create table if not exists public.feature_entitlements (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  feature text not null check (char_length(btrim(feature)) between 1 and 80),
  enabled boolean not null default true,
  limit_value int check (limit_value is null or limit_value >= 0),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, feature)
);
alter table public.feature_entitlements enable row level security;
drop policy if exists feature_entitlements_member_read on public.feature_entitlements;
create policy feature_entitlements_member_read on public.feature_entitlements
  for select using (public.is_workspace_member(workspace_id) or public.is_platform_admin());
drop policy if exists feature_entitlements_admin_write on public.feature_entitlements;
create policy feature_entitlements_admin_write on public.feature_entitlements
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());
revoke all on public.feature_entitlements from public, anon, authenticated;
grant select, insert, update, delete on public.feature_entitlements to authenticated;
grant select, insert, update, delete on public.feature_entitlements to service_role;

-- ---------- internal ledger core (owner-only execution) ----------
create or replace function public.credit_balance_of(p_workspace_id uuid)
returns int
language sql stable security definer
set search_path = public
as $$
  select coalesce(sum(delta), 0)::int
  from public.ai_credit_transactions
  where workspace_id = p_workspace_id;
$$;
revoke all on function public.credit_balance_of(uuid) from public, anon, authenticated;

create or replace function public.apply_credit_transaction(
  p_workspace_id uuid, p_delta int, p_kind text, p_reason text, p_idempotency_key text
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_balance int;
  v_existing record;
  v_new_balance int;
begin
  -- Serialize concurrent adjustments for the same workspace (race-safe).
  perform 1 from public.workspaces where id = p_workspace_id for update;
  if not found then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;

  if p_idempotency_key is not null then
    select balance_after into v_existing
    from public.ai_credit_transactions
    where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key
    limit 1;
    if found then
      return jsonb_build_object('applied', false, 'duplicate', true,
        'balance_after', v_existing.balance_after, 'delta', p_delta, 'kind', p_kind);
    end if;
  end if;

  v_balance := public.credit_balance_of(p_workspace_id);
  v_new_balance := v_balance + p_delta;
  if v_new_balance < 0 then
    raise exception 'insufficient credits: balance % cannot absorb delta %', v_balance, p_delta
      using errcode = '53400';
  end if;

  insert into public.ai_credit_transactions (workspace_id, delta, reason, balance_after, kind, idempotency_key)
  values (p_workspace_id, p_delta, p_reason, v_new_balance, p_kind, p_idempotency_key);

  return jsonb_build_object('applied', true, 'duplicate', false,
    'balance_after', v_new_balance, 'delta', p_delta, 'kind', p_kind);
end;
$$;
revoke all on function public.apply_credit_transaction(uuid, int, text, text, text) from public, anon, authenticated;

-- ---------- public RPC: balance (authorized read) ----------
create or replace function public.credit_balance(p_workspace_id uuid)
returns int
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not (public.is_platform_admin() or public.is_workspace_member(p_workspace_id)
          or auth.uid() is null) then
    raise exception 'not authorized to read this workspace balance' using errcode = '42501';
  end if;
  return public.credit_balance_of(p_workspace_id);
end;
$$;
revoke all on function public.credit_balance(uuid) from public;
grant execute on function public.credit_balance(uuid) to authenticated;
grant execute on function public.credit_balance(uuid) to service_role;

-- ---------- public RPC: admin adjustment (audited, idempotent) ----------
create or replace function public.admin_adjust_credits(
  p_workspace_id uuid, p_delta int, p_reason text, p_idempotency_key text
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'platform admin required' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'delta must be a non-zero whole number' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'a reason of at least 3 characters is required' using errcode = '22023';
  end if;

  v_result := public.apply_credit_transaction(
    p_workspace_id, p_delta, 'admin_adjustment', btrim(p_reason), p_idempotency_key);

  if (v_result->>'applied')::boolean then
    insert into public.credit_adjustments (workspace_id, admin_id, delta, balance_after, reason, idempotency_key)
    values (p_workspace_id, auth.uid(), p_delta, (v_result->>'balance_after')::int,
            btrim(p_reason), coalesce(p_idempotency_key, gen_random_uuid()::text))
    on conflict (admin_id, idempotency_key) do nothing;
    insert into public.audit_logs (actor_id, actor_role, workspace_id, action, target)
    values (auth.uid(), 'admin', p_workspace_id, 'credit_adjustment',
            'delta=' || p_delta || ' reason=' || btrim(p_reason));
  end if;

  return v_result;
end;
$$;
revoke all on function public.admin_adjust_credits(uuid, int, text, text) from public;
grant execute on function public.admin_adjust_credits(uuid, int, text, text) to authenticated;
grant execute on function public.admin_adjust_credits(uuid, int, text, text) to service_role;

-- ---------- public RPC: spend (member of workspace, or service role) ----------
create or replace function public.spend_credits(
  p_workspace_id uuid, p_amount int, p_reason text, p_idempotency_key text
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be a positive whole number' using errcode = '22023';
  end if;
  if not (auth.uid() is null or public.is_platform_admin()
          or public.is_workspace_member(p_workspace_id)) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;
  return public.apply_credit_transaction(
    p_workspace_id, -p_amount, 'spend', coalesce(nullif(btrim(p_reason), ''), 'generation'), p_idempotency_key);
end;
$$;
revoke all on function public.spend_credits(uuid, int, text, text) from public;
grant execute on function public.spend_credits(uuid, int, text, text) to authenticated;
grant execute on function public.spend_credits(uuid, int, text, text) to service_role;

-- ---------- public RPC: refund (service role / admin only — never self-mint) ----------
create or replace function public.refund_credits(
  p_workspace_id uuid, p_amount int, p_reason text, p_idempotency_key text
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be a positive whole number' using errcode = '22023';
  end if;
  if not (auth.uid() is null or public.is_platform_admin()) then
    raise exception 'refunds require the service role or a platform admin' using errcode = '42501';
  end if;
  v_result := public.apply_credit_transaction(
    p_workspace_id, p_amount, 'refund', coalesce(nullif(btrim(p_reason), ''), 'generation refund'), p_idempotency_key);
  if (v_result->>'applied')::boolean then
    insert into public.audit_logs (actor_id, actor_role, workspace_id, action, target)
    values (auth.uid(), case when auth.uid() is null then 'service' else 'admin' end,
            p_workspace_id, 'credit_refund',
            'amount=' || p_amount || ' reason=' || coalesce(nullif(btrim(p_reason), ''), 'generation refund'));
  end if;
  return v_result;
end;
$$;
revoke all on function public.refund_credits(uuid, int, text, text) from public;
grant execute on function public.refund_credits(uuid, int, text, text) to authenticated;
grant execute on function public.refund_credits(uuid, int, text, text) to service_role;

-- ---------- public RPC: feature entitlement upsert (admin, audited) ----------
create or replace function public.admin_set_feature_entitlement(
  p_workspace_id uuid, p_feature text, p_enabled boolean, p_limit int
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_row record;
begin
  if not public.is_platform_admin() then
    raise exception 'platform admin required' using errcode = '42501';
  end if;
  if p_feature is null or char_length(btrim(p_feature)) not between 1 and 80 then
    raise exception 'feature name is required (1-80 chars)' using errcode = '22023';
  end if;
  if p_limit is not null and p_limit < 0 then
    raise exception 'limit must be >= 0 or null' using errcode = '22023';
  end if;

  insert into public.feature_entitlements (workspace_id, feature, enabled, limit_value, updated_by, updated_at)
  values (p_workspace_id, btrim(p_feature), coalesce(p_enabled, true), p_limit, auth.uid(), now())
  on conflict (workspace_id, feature) do update
    set enabled = excluded.enabled, limit_value = excluded.limit_value,
        updated_by = excluded.updated_by, updated_at = now()
  returning * into v_row;

  insert into public.audit_logs (actor_id, actor_role, workspace_id, action, target)
  values (auth.uid(), 'admin', p_workspace_id, 'feature_entitlement',
          btrim(p_feature) || ' enabled=' || coalesce(p_enabled, true)::text
          || ' limit=' || coalesce(p_limit::text, 'null'));

  return jsonb_build_object('workspace_id', v_row.workspace_id, 'feature', v_row.feature,
    'enabled', v_row.enabled, 'limit_value', v_row.limit_value);
end;
$$;
revoke all on function public.admin_set_feature_entitlement(uuid, text, boolean, int) from public;
grant execute on function public.admin_set_feature_entitlement(uuid, text, boolean, int) to authenticated;
grant execute on function public.admin_set_feature_entitlement(uuid, text, boolean, int) to service_role;

-- ---------- private media storage bucket (Supabase only; skipped elsewhere) ----------
-- Object keys are workspace-scoped: media/<workspace_id>/<file>. Access is
-- authenticated-only and limited to members of the folder's workspace.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public)
    values ('media', 'media', false)
    on conflict (id) do nothing;

    execute 'drop policy if exists media_ws_select on storage.objects';
    execute 'create policy media_ws_select on storage.objects for select to authenticated
      using (bucket_id = ''media''
        and (storage.foldername(name))[1] ~ ''^[0-9a-fA-F-]{36}$''
        and public.is_workspace_member(((storage.foldername(name))[1])::uuid))';

    execute 'drop policy if exists media_ws_insert on storage.objects';
    execute 'create policy media_ws_insert on storage.objects for insert to authenticated
      with check (bucket_id = ''media''
        and (storage.foldername(name))[1] ~ ''^[0-9a-fA-F-]{36}$''
        and public.is_workspace_member(((storage.foldername(name))[1])::uuid))';

    execute 'drop policy if exists media_ws_update on storage.objects';
    execute 'create policy media_ws_update on storage.objects for update to authenticated
      using (bucket_id = ''media''
        and (storage.foldername(name))[1] ~ ''^[0-9a-fA-F-]{36}$''
        and public.is_workspace_member(((storage.foldername(name))[1])::uuid))
      with check (bucket_id = ''media''
        and (storage.foldername(name))[1] ~ ''^[0-9a-fA-F-]{36}$''
        and public.is_workspace_member(((storage.foldername(name))[1])::uuid))';

    execute 'drop policy if exists media_ws_delete on storage.objects';
    execute 'create policy media_ws_delete on storage.objects for delete to authenticated
      using (bucket_id = ''media''
        and (storage.foldername(name))[1] ~ ''^[0-9a-fA-F-]{36}$''
        and public.is_workspace_member(((storage.foldername(name))[1])::uuid))';
  end if;
end $$;
