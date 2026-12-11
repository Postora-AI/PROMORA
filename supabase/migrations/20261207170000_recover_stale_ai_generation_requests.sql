-- PROMORA migration 016 — recover abandoned AI generation attempts safely.
-- A request can remain pending if an Edge Function is terminated after its
-- credit debit. On retry, recover only requests older than the provider timeout
-- window; refund the matching debit idempotently before marking the request failed.

create or replace function public.recover_stale_ai_generation_request(
  p_workspace_id uuid,
  p_request_id uuid
)
returns table(recovered boolean, outcome text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_status text;
  request_updated_at timestamptz;
  debit_id uuid;
begin
  if p_workspace_id is null or p_request_id is null then
    raise exception 'workspace_and_request_id_required' using errcode = '22023';
  end if;

  select r.status, r.updated_at
    into request_status, request_updated_at
  from public.ai_generation_requests r
  where r.workspace_id = p_workspace_id
    and r.request_id = p_request_id
  for update;

  if not found then
    return query select false, 'request_not_found'::text;
    return;
  end if;

  if request_status <> 'pending' then
    return query select false, 'request_not_pending'::text;
    return;
  end if;

  -- Provider calls are bounded to 25 seconds. Five minutes leaves ample
  -- execution margin while preventing an active request from being reclaimed.
  if request_updated_at > now() - interval '5 minutes' then
    return query select false, 'request_not_stale'::text;
    return;
  end if;

  select t.id
    into debit_id
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id
    and t.request_id = p_request_id
    and t.delta < 0
  for update;

  if debit_id is not null then
    perform 1
    from public.refund_workspace_ai_credits(
      debit_id,
      'ai_generation_stale_request_recovery'
    );
  end if;

  update public.ai_generation_requests
  set status = 'failed',
      credit_transaction_id = debit_id,
      error_code = case
        when debit_id is null then 'stale_request_recovered_no_debit'
        else 'stale_request_recovered_refunded'
      end,
      updated_at = now()
  where workspace_id = p_workspace_id
    and request_id = p_request_id
    and status = 'pending';

  return query select true,
    case when debit_id is null
      then 'stale_request_failed_no_debit'::text
      else 'stale_request_failed_and_refunded'::text
    end;
end;
$$;

revoke all on function public.recover_stale_ai_generation_request(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.recover_stale_ai_generation_request(uuid, uuid)
  to service_role;

comment on function public.recover_stale_ai_generation_request(uuid, uuid) is
  'Service-role-only recovery for pending AI requests older than five minutes. Locks the request, idempotently refunds any matching debit, then marks the request failed.';
