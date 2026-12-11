-- 009_meta_insights_sync_scheduler.sql
-- Source-only scheduler state and lease. Applying this migration does not
-- enable pg_cron, pg_net, deploy an Edge Function, or create a scheduled job.

create table if not exists public.meta_insights_sync_state (
  singleton boolean primary key default true check (singleton is true),
  cursor_after_id uuid references public.social_accounts(id) on delete set null,
  lease_expires_at timestamptz,
  last_started_at timestamptz,
  last_completed_at timestamptz,
  last_error_code text,
  last_accounts_processed integer not null default 0 check (last_accounts_processed >= 0),
  last_failed_accounts integer not null default 0 check (last_failed_accounts >= 0),
  updated_at timestamptz not null default now()
);

alter table public.meta_insights_sync_state enable row level security;
revoke all on public.meta_insights_sync_state from public, anon, authenticated;
grant all on public.meta_insights_sync_state to service_role;

insert into public.meta_insights_sync_state (singleton)
values (true)
on conflict (singleton) do nothing;

create or replace function public.claim_meta_insights_sync_lease(p_lease_seconds integer default 180)
returns table(cursor_after_id uuid)
language plpgsql
security invoker
set search_path = public
as $claim$
begin
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 600 then
    raise exception 'invalid_meta_sync_lease' using errcode = '22023';
  end if;

  return query
  update public.meta_insights_sync_state s
  set lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      last_started_at = now(),
      updated_at = now()
  where s.singleton = true
    and (s.lease_expires_at is null or s.lease_expires_at < now())
  returning s.cursor_after_id;
end;
$claim$;

revoke all on function public.claim_meta_insights_sync_lease(integer) from public, anon, authenticated;
grant execute on function public.claim_meta_insights_sync_lease(integer) to service_role;
