-- PROMORA migration 009 — keep the public credit RPC invoker-scoped
-- The SECURITY DEFINER debit routine remains in the unexposed private schema.
-- The exposed public wrapper must not itself be SECURITY DEFINER.

grant usage on schema private to authenticated;
grant execute on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated;

create or replace function public.consume_workspace_ai_credits(
  p_workspace_id uuid,
  p_amount integer,
  p_request_id uuid,
  p_reason text default 'ai_generation'
)
returns table(transaction_id uuid, balance_after integer)
language sql
security invoker
set search_path = ''
as $$
  select * from private.consume_workspace_ai_credits(
    p_workspace_id, p_amount, p_request_id, p_reason
  );
$$;

revoke all on function public.consume_workspace_ai_credits(uuid, integer, uuid, text) from public, anon;
grant execute on function public.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated;

comment on function public.consume_workspace_ai_credits(uuid, integer, uuid, text) is
  'Invoker-scoped public RPC delegating to a private SECURITY DEFINER routine; authenticated members with eligible workspace roles may debit credits.';
