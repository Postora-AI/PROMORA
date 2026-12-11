-- PROMORA publishing hardening: approval gate, workspace-safe media and bounded retries.
-- Preview branch only. Apply only after SQL review and staging concurrency tests.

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

  -- A worker crash must not leave a job reclaimable forever.
  update public.publishing_jobs as j
     set status = 'failed',
         completed_at = pg_catalog.now(),
         lease_token = null,
         lease_expires_at = null,
         error_detail = 'retry_limit_exceeded'
   where j.status = 'running'
     and j.lease_expires_at < pg_catalog.now()
     and j.attempts >= 5;

  -- Keep the content state consistent when its final worker lease expires.
  update public.content_items as c
     set status = 'failed',
         updated_at = pg_catalog.now()
   where c.status in ('scheduled', 'publishing')
     and exists (
       select 1
         from public.publishing_jobs as j
        where j.content_id = c.id
          and j.workspace_id = c.workspace_id
          and j.status = 'failed'
          and j.error_detail = 'retry_limit_exceeded'
     );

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
      left join public.media_assets as m
        on m.id = c.media_asset_id
       and m.workspace_id = j.workspace_id
     where (
         (j.status = 'queued' and coalesce(j.run_at, '-infinity'::timestamptz) <= pg_catalog.now())
         or (j.status = 'running' and j.lease_expires_at < pg_catalog.now())
       )
       and j.attempts < 5
       and c.status = 'scheduled'
       and a.status = 'connected'
       and (c.media_asset_id is null or m.id is not null)
       -- Both the content and account may independently require approval.
       -- The newest client review must be approved; a newer change request
       -- invalidates an older approval.
       and (
         (c.publishing_mode <> 'approval_required' and a.publishing_mode <> 'approval_required')
         or (
           select r.decision
             from public.content_reviews as r
            where r.workspace_id = j.workspace_id
              and r.content_item_id = c.id
            order by r.created_at desc, r.id desc
            limit 1
         ) = 'approved'
       )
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
           completed_at = null,
           error_detail = null,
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

comment on function public.claim_due_publishing_jobs(integer, integer) is
  'Service-role-only atomic claim. Requires scheduled content, connected same-workspace account, workspace-matched media, latest approval when required, and fewer than five attempts. Worker must guard all completion updates with lease_token.';
