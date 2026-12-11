-- Provider result persistence for lease-guarded publishing.
-- Preview branch only. Requires the three preceding publishing migrations.

begin;

alter table public.publishing_jobs
  add column if not exists provider_post_id text,
  add column if not exists provider_permalink text,
  add column if not exists published_at timestamptz;

create unique index if not exists publishing_jobs_provider_post_uidx
  on public.publishing_jobs (social_account_id, provider_post_id)
  where provider_post_id is not null;

-- The old signature is not deployed to staging; replace it before first rollout.
drop function if exists public.complete_publishing_job(uuid, uuid, uuid);

create function public.complete_publishing_job(
  p_job_id uuid,
  p_workspace_id uuid,
  p_lease_token uuid,
  p_provider_post_id text,
  p_provider_permalink text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_content_id uuid;
  v_provider_id text;
  v_permalink text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  v_provider_id := nullif(pg_catalog.btrim(p_provider_post_id), '');
  v_permalink := nullif(pg_catalog.btrim(p_provider_permalink), '');

  if v_provider_id is null or pg_catalog.length(v_provider_id) > 256 then
    raise exception 'invalid_provider_post_id' using errcode = '22023';
  end if;
  if v_permalink is not null and
     (pg_catalog.length(v_permalink) > 2048 or v_permalink !~ '^https://([a-z0-9-]+[.])?(facebook|instagram)[.]com/') then
    raise exception 'invalid_provider_permalink' using errcode = '22023';
  end if;

  update public.publishing_jobs as j
     set status = 'succeeded',
         provider_post_id = v_provider_id,
         provider_permalink = v_permalink,
         published_at = pg_catalog.now(),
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

revoke all on function public.complete_publishing_job(uuid, uuid, uuid, text, text) from public;
revoke all on function public.complete_publishing_job(uuid, uuid, uuid, text, text) from anon;
revoke all on function public.complete_publishing_job(uuid, uuid, uuid, text, text) from authenticated;
grant execute on function public.complete_publishing_job(uuid, uuid, uuid, text, text) to service_role;

comment on function public.complete_publishing_job(uuid, uuid, uuid, text, text) is
  'Service-role-only success transition; persists provider post identity and requires the current unexpired workspace lease.';

commit;
