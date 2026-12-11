-- Additive publishing-job lease and atomic claim primitives.
-- This migration is intentionally committed to the Preview feature branch only.
-- It is not applied to the hosted staging or Production database by this commit.

begin;

alter table public.publishing_jobs
  add column if not exists lease_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists idempotency_key uuid not null default gen_random_uuid(),
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz;

create unique index if not exists publishing_jobs_idempotency_key_uidx
  on public.publishing_jobs (idempotency_key);

create index if not exists publishing_jobs_claim_due_idx
  on public.publishing_jobs (run_at, created_at)
  where status = 'queued';

create index if not exists publishing_jobs_expired_lease_idx
  on public.publishing_jobs (lease_expires_at)
  where status = 'running';

-- Workers can claim due jobs in one transaction. SKIP LOCKED prevents two
-- concurrent workers from claiming the same row. A running job is reclaimable
-- only after its lease expires. Workspace consistency is checked against both
-- the content item and connected social account before a row is claimable.
create or replace function public.claim_due_publishing_jobs(
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns setof public.publishing_jobs
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select j.id
    from public.publishing_jobs as j
    join public.content_items as c
      on c.id = j.content_id
     and c.workspace_id = j.workspace_id
    join public.social_accounts as a
      on a.id = j.social_account_id
     and a.workspace_id = j.workspace_id
    where (
        (j.status = 'queued' and coalesce(j.run_at, '-infinity'::timestamptz) <= pg_catalog.now())
        or (j.status = 'running' and j.lease_expires_at < pg_catalog.now())
      )
      and a.status = 'connected'
    order by coalesce(j.run_at, j.created_at), j.created_at, j.id
    for update of j skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 50))
  ), claimed as (
    update public.publishing_jobs as j
       set status = 'running',
           lease_token = pg_catalog.gen_random_uuid(),
           lease_expires_at = pg_catalog.now() +
             pg_catalog.make_interval(secs => greatest(30, least(coalesce(p_lease_seconds, 120), 600))),
           started_at = coalesce(j.started_at, pg_catalog.now()),
           attempts = j.attempts + 1
      from candidates as c
     where j.id = c.id
    returning j.*
  )
  select claimed.* from claimed;
end;
$function$;

revoke all on function public.claim_due_publishing_jobs(integer, integer) from public;
revoke all on function public.claim_due_publishing_jobs(integer, integer) from anon;
revoke all on function public.claim_due_publishing_jobs(integer, integer) from authenticated;
grant execute on function public.claim_due_publishing_jobs(integer, integer) to service_role;

commit;

-- Operational requirements not implemented by this migration:
-- * worker must verify lease_token before every state transition;
-- * worker must re-check approval state and provider scopes before publishing;
-- * provider timeouts with ambiguous outcomes require reconciliation, not blind retry;
-- * cap attempts and persist sanitized errors in a separate worker implementation;
-- * do not expose the claim RPC or token-vault data to browser roles.