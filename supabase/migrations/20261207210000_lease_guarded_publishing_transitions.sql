-- Lease-token guarded publishing transitions.
-- Preview branch only; requires 20261207190000 and 20261207200000 first.

create or replace function public.complete_publishing_job(
  p_job_id uuid,
  p_workspace_id uuid,
  p_lease_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_content_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  update public.publishing_jobs as j
     set status = 'succeeded',
         completed_at = pg_catalog.now(),
         lease_token = null,
         lease_expires_at = null,
         error_detail = null
   where j.id = p_job_id
     and j.workspace_id = p_workspace_id
     and j.status = 'running'
     and j.lease_token = p_lease_token
     and j.lease_expires_at > pg_catalog.now()
  returning j.content_id into v_content_id;

  if not found then
    return false;
  end if;

  update public.content_items as c
     set status = 'published',
         updated_at = pg_catalog.now()
   where c.id = v_content_id
     and c.workspace_id = p_workspace_id
     and c.status in ('scheduled', 'publishing');

  return true;
end;
$function$;

create or replace function public.fail_publishing_job(
  p_job_id uuid,
  p_workspace_id uuid,
  p_lease_token uuid,
  p_error_code text,
  p_retry_after_seconds integer default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_content_id uuid;
  v_next_status text;
  v_safe_error text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  v_safe_error := case
    when p_error_code in ('provider_rate_limited', 'provider_temporary', 'provider_timeout_ambiguous', 'token_expired', 'media_rejected', 'approval_revoked', 'provider_permanent') then p_error_code
    else 'provider_error'
  end;

  update public.publishing_jobs as j
     set status = case
           when p_retry_after_seconds is not null
            and p_retry_after_seconds > 0
            and j.attempts < 5
            and v_safe_error in ('provider_rate_limited', 'provider_temporary', 'provider_timeout_ambiguous')
           then 'queued'
           else 'failed'
         end,
         run_at = case
           when p_retry_after_seconds is not null
            and p_retry_after_seconds > 0
            and j.attempts < 5
            and v_safe_error in ('provider_rate_limited', 'provider_temporary', 'provider_timeout_ambiguous')
           then pg_catalog.now() + pg_catalog.make_interval(secs => greatest(15, least(p_retry_after_seconds, 3600)))
           else j.run_at
         end,
         completed_at = case
           when p_retry_after_seconds is not null
            and p_retry_after_seconds > 0
            and j.attempts < 5
            and v_safe_error in ('provider_rate_limited', 'provider_temporary', 'provider_timeout_ambiguous')
           then null
           else pg_catalog.now()
         end,
         lease_token = null,
         lease_expires_at = null,
         error_detail = v_safe_error
   where j.id = p_job_id
     and j.workspace_id = p_workspace_id
     and j.status = 'running'
     and j.lease_token = p_lease_token
     and j.lease_expires_at > pg_catalog.now()
  returning j.content_id, j.status into v_content_id, v_next_status;

  if not found then
    return 'stale_lease';
  end if;

  if v_next_status = 'failed' then
    update public.content_items as c
       set status = 'failed',
           updated_at = pg_catalog.now()
     where c.id = v_content_id
       and c.workspace_id = p_workspace_id
       and c.status in ('scheduled', 'publishing');
  end if;

  return v_next_status;
end;
$function$;

revoke all on function public.complete_publishing_job(uuid, uuid, uuid) from public;
revoke all on function public.complete_publishing_job(uuid, uuid, uuid) from anon;
revoke all on function public.complete_publishing_job(uuid, uuid, uuid) from authenticated;
grant execute on function public.complete_publishing_job(uuid, uuid, uuid) to service_role;

revoke all on function public.fail_publishing_job(uuid, uuid, uuid, text, integer) from public;
revoke all on function public.fail_publishing_job(uuid, uuid, uuid, text, integer) from anon;
revoke all on function public.fail_publishing_job(uuid, uuid, uuid, text, integer) from authenticated;
grant execute on function public.fail_publishing_job(uuid, uuid, uuid, text, integer) to service_role;

comment on function public.complete_publishing_job(uuid, uuid, uuid) is
  'Service-role-only success transition; requires current unexpired lease token and same workspace.';
comment on function public.fail_publishing_job(uuid, uuid, uuid, text, integer) is
  'Service-role-only failure/retry transition; requires current unexpired lease token, allowlisted error codes, and bounded retry delay.';
