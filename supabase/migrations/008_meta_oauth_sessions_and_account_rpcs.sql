-- 008_meta_oauth_sessions_and_account_rpcs.sql
-- Server-only persistence required by the Meta OAuth Edge Function.
-- OAuth state and encrypted candidate payloads never become browser-readable.

create table if not exists public.meta_oauth_sessions (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique
    check (state_hash ~ '^[0-9a-f]{64}$'),
  actor_id uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  selection_claimed_at timestamptz,
  candidates_ciphertext text,
  created_at timestamptz not null default now(),
  constraint meta_oauth_selection_requires_consumption
    check (selection_claimed_at is null or consumed_at is not null),
  constraint meta_oauth_candidates_require_consumption
    check (candidates_ciphertext is null or consumed_at is not null)
);

alter table public.meta_oauth_sessions enable row level security;
revoke all on public.meta_oauth_sessions from public, anon, authenticated;
grant all on public.meta_oauth_sessions to service_role;

create index if not exists idx_meta_oauth_sessions_expiry
  on public.meta_oauth_sessions (expires_at);
create index if not exists idx_meta_oauth_sessions_workspace_actor
  on public.meta_oauth_sessions (workspace_id, actor_id, created_at desc);

-- The Edge Function verifies the actor's workspace role before calling these
-- RPCs. The RPCs are service-role-only and keep account + encrypted token
-- persistence atomic within one database transaction.
create or replace function public.save_meta_social_account(
  p_workspace_id uuid,
  p_platform text,
  p_external_account_id text,
  p_display_name text,
  p_encrypted_token text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_account_id uuid;
begin
  if p_workspace_id is null
    or p_platform is null
    or p_platform not in ('facebook', 'instagram')
    or nullif(btrim(p_external_account_id), '') is null
    or nullif(p_encrypted_token, '') is null
    or length(p_encrypted_token) > 90000 then
    raise exception 'invalid_meta_account_payload' using errcode = '22023';
  end if;

  insert into public.social_accounts (
    workspace_id, platform, external_account_id, display_name, status
  ) values (
    p_workspace_id, p_platform, btrim(p_external_account_id),
    nullif(btrim(p_display_name), ''), 'connected'
  )
  on conflict (workspace_id, platform, external_account_id)
  do update set
    display_name = excluded.display_name,
    status = 'connected'
  returning id into v_account_id;

  insert into public.social_token_vault (
    social_account_id, workspace_id, encrypted_token
  ) values (
    v_account_id, p_workspace_id, p_encrypted_token
  )
  on conflict (social_account_id)
  do update set
    workspace_id = excluded.workspace_id,
    encrypted_token = excluded.encrypted_token,
    updated_at = now();

  return v_account_id;
end;
$$;

create or replace function public.disconnect_meta_social_account(
  p_workspace_id uuid,
  p_social_account_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_account_id uuid;
begin
  if p_workspace_id is null or p_social_account_id is null then
    raise exception 'invalid_meta_disconnect_payload' using errcode = '22023';
  end if;

  update public.social_accounts
  set status = 'revoked'
  where id = p_social_account_id
    and workspace_id = p_workspace_id
    and platform in ('facebook', 'instagram')
    and status <> 'revoked'
  returning id into v_account_id;

  if v_account_id is null then
    return false;
  end if;

  delete from public.social_token_vault
  where social_account_id = v_account_id
    and workspace_id = p_workspace_id;

  return true;
end;
$$;

-- Idempotent normalized metric write API. The expression index in migration
-- 007 intentionally treats null period boundaries as the observation timestamp;
-- this RPC uses the exact same conflict target so retries update, not duplicate.
create or replace function public.upsert_social_metric_snapshot(
  p_workspace_id uuid,
  p_social_account_id uuid,
  p_provider text,
  p_provider_object_type text,
  p_provider_object_id text,
  p_metric_key text,
  p_metric_value numeric,
  p_observed_at timestamptz,
  p_content_item_id uuid default null,
  p_period_start timestamptz default null,
  p_period_end timestamptz default null,
  p_source_api text default 'meta_graph'
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $metric$1declare
  v_snapshot_id uuid;
begin
  if p_workspace_id is null or p_social_account_id is null
    or p_provider not in ('facebook', 'instagram')
    or p_provider_object_type not in ('account', 'post')
    or nullif(btrim(p_provider_object_id), '') is null
    or nullif(btrim(p_metric_key), '') is null
    or p_metric_value is null or p_metric_value < 0
    or p_observed_at is null
    or nullif(btrim(p_source_api), '') is null then
    raise exception 'invalid_social_metric_payload' using errcode = '22023';
  end if;

  insert into public.social_metric_snapshots (
    workspace_id, social_account_id, content_item_id, provider,
    provider_object_type, provider_object_id, metric_key, metric_value,
    observed_at, period_start, period_end, fetched_at, source_api
  ) values (
    p_workspace_id, p_social_account_id, p_content_item_id, p_provider,
    p_provider_object_type, btrim(p_provider_object_id), btrim(p_metric_key),
    p_metric_value, p_observed_at, p_period_start, p_period_end, now(),
    btrim(p_source_api)
  )
  on conflict (
    workspace_id, social_account_id, provider, provider_object_type,
    provider_object_id, metric_key,
    (coalesce(period_start, observed_at)),
    (coalesce(period_end, observed_at)),
    source_api
  )
  do update set
    content_item_id = excluded.content_item_id,
    metric_value = excluded.metric_value,
    observed_at = excluded.observed_at,
    period_start = excluded.period_start,
    period_end = excluded.period_end,
    fetched_at = now()
  returning id into v_snapshot_id;

  return v_snapshot_id;
end;
$metric$;

revoke all on function public.save_meta_social_account(uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.disconnect_meta_social_account(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.save_meta_social_account(uuid, text, text, text, text)
  to service_role;
grant execute on function public.disconnect_meta_social_account(uuid, uuid)
  to service_role;
revoke all on function public.upsert_social_metric_snapshot(uuid, uuid, text, text, text, text, numeric, timestamptz, uuid, timestamptz, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.upsert_social_metric_snapshot(uuid, uuid, text, text, text, text, numeric, timestamptz, uuid, timestamptz, timestamptz, text)
  to service_role;
