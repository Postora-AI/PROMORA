-- Serialize individual-user credit adjustments with generation debits and refunds.
-- All credit mutations for a workspace share the same transaction-scoped lock.
create or replace function private.admin_adjust_user_credits(
  p_user_id uuid,
  p_workspace_id uuid,
  p_delta integer,
  p_reason text default 'admin_user_adjustment'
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
  if p_user_id is null or p_workspace_id is null or p_delta is null or p_delta = 0 then
    raise exception 'user_workspace_and_nonzero_delta_required' using errcode = '22023';
  end if;
  if abs(p_delta::bigint) > 2000000000 then
    raise exception 'credit_adjustment_out_of_range' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = p_user_id
  ) then
    raise exception 'user_not_in_workspace' using errcode = '42501';
  end if;

  -- Match private.consume_workspace_ai_credits and refund_workspace_ai_credits.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_workspace_id::text, 0)
  );

  select coalesce(sum(t.delta), 0)
    into v_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id
    and t.subject_user_id = p_user_id;

  if v_balance + p_delta < 0 then
    raise exception 'user_credit_balance_cannot_be_negative' using errcode = '22023';
  end if;

  insert into public.ai_credit_transactions (
    workspace_id, subject_user_id, delta, reason, balance_after
  ) values (
    p_workspace_id,
    p_user_id,
    p_delta,
    left('admin_user:' || coalesce(nullif(trim(p_reason), ''), 'adjustment'), 120),
    (v_balance + p_delta)::integer
  )
  returning id into v_id;

  insert into public.audit_logs(actor_id, actor_role, workspace_id, action, target)
  values (auth.uid(), 'platform_admin', p_workspace_id, 'user_credit_adjusted', p_user_id::text);

  return query select (v_balance + p_delta)::integer, v_id;
end;
$$;

revoke all on function private.admin_adjust_user_credits(uuid, uuid, integer, text) from public, anon;
grant execute on function private.admin_adjust_user_credits(uuid, uuid, integer, text) to authenticated, service_role;
