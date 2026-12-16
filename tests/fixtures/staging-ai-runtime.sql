-- Sanitized disposable PGlite runtime fixture for the observed Hosted Staging
-- AI ledger/request contract (17 Dec 2026). No production rows or secrets.
-- RPC bodies below are copied from read-only pg_get_functiondef inspection.
create schema auth;
create schema private;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create table auth.users (id uuid primary key, email text);
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user'
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'workspace_member'
    check (role = any (array['workspace_owner','workspace_admin','workspace_member','workspace_client']::text[])),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table public.workspace_entitlements (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  unlimited_credits boolean not null default false,
  feature_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(feature_overrides) = 'object'),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table public.user_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  unlimited_credits boolean not null default false,
  feature_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(feature_overrides) = 'object'),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table public.ai_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  delta integer not null,
  reason text,
  balance_after integer,
  created_at timestamptz not null default now(),
  request_id uuid,
  reverses_transaction_id uuid references public.ai_credit_transactions(id) on delete restrict,
  usage_amount integer,
  subject_user_id uuid references auth.users(id) on delete cascade
);
create unique index ai_credit_transactions_one_refund_per_debit_uidx
  on public.ai_credit_transactions(reverses_transaction_id)
  where reverses_transaction_id is not null;
create unique index ai_credit_transactions_workspace_request_uidx
  on public.ai_credit_transactions(workspace_id, request_id)
  where request_id is not null;
create index ai_credit_transactions_user_balance_idx
  on public.ai_credit_transactions(workspace_id, subject_user_id)
  where subject_user_id is not null;

create table public.ai_generation_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  prompt_hash text not null check (prompt_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status = any (array['pending','succeeded','failed']::text[])),
  result jsonb,
  credit_transaction_id uuid references public.ai_credit_transactions(id) on delete set null,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, request_id)
);
create index ai_generation_requests_actor_id_idx on public.ai_generation_requests(actor_id);
create index ai_generation_requests_credit_transaction_id_idx on public.ai_generation_requests(credit_transaction_id);

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('super_admin', 'admin')
  );
$function$;

create or replace function private.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws and user_id = auth.uid()
  ) or exists (
    select 1 from public.workspaces
    where id = ws and owner_id = auth.uid()
  );
$function$;

create or replace function private.is_workspace_client(ws uuid, member_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = member_id and m.role = 'workspace_client'
  );
$function$;

create or replace function private.consume_workspace_ai_credits(
  p_workspace_id uuid, p_amount integer, p_request_id uuid,
  p_reason text default 'ai_generation'
) returns table(transaction_id uuid, balance_after integer)
language plpgsql security definer set search_path to ''
as $function$
declare
  actor_role text;
  current_balance bigint;
  user_balance bigint;
  use_user_balance boolean := false;
  existing_id uuid;
  existing_delta integer;
  existing_usage integer;
  existing_balance integer;
  unlimited boolean := false;
  new_id uuid;
  charged_delta integer;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_request_id is null then
    raise exception 'workspace_and_request_id_required' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 10000 then
    raise exception 'invalid_credit_amount' using errcode = '22023';
  end if;

  select m.role into actor_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
  if actor_role is null or actor_role not in ('workspace_owner','workspace_admin','workspace_member') then
    raise exception 'workspace_ai_permission_denied' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text, 0));

  select m.role into actor_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
  if actor_role is null or actor_role not in ('workspace_owner','workspace_admin','workspace_member') then
    raise exception 'workspace_ai_permission_denied' using errcode = '42501';
  end if;

  select (
    coalesce((select e.unlimited_credits from public.workspace_entitlements e where e.workspace_id = p_workspace_id), false)
    or coalesce((select ue.unlimited_credits from public.user_entitlements ue where ue.user_id = (select auth.uid())), false)
  ) into unlimited;

  select coalesce(sum(t.delta), 0) into user_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id and t.subject_user_id = (select auth.uid());
  select coalesce(sum(t.delta), 0) into current_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id and t.subject_user_id is null;
  if not unlimited and user_balance >= p_amount then
    use_user_balance := true;
    current_balance := user_balance;
  end if;

  select t.id, t.delta, t.usage_amount, t.balance_after
    into existing_id, existing_delta, existing_usage, existing_balance
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id and t.request_id = p_request_id;
  if existing_id is not null then
    if coalesce(existing_usage, -existing_delta) <> p_amount then
      raise exception 'idempotency_key_reused_with_different_amount' using errcode = '22023';
    end if;
    return query select existing_id, existing_balance;
    return;
  end if;

  if not unlimited and current_balance < p_amount then
    raise exception 'insufficient_ai_credits' using errcode = 'P0001';
  end if;
  charged_delta := case when unlimited then 0 else -p_amount end;
  insert into public.ai_credit_transactions (
    workspace_id, subject_user_id, delta, reason, balance_after, request_id, usage_amount
  ) values (
    p_workspace_id, case when use_user_balance then (select auth.uid()) else null end, charged_delta,
    left(case when unlimited then 'unlimited_usage:' else '' end ||
      coalesce(nullif(trim(p_reason), ''), 'ai_generation'), 120),
    current_balance::integer, p_request_id, p_amount
  ) returning id into new_id;

  return query select new_id, current_balance::integer;
end;
$function$;

create or replace function public.consume_workspace_ai_credits(
  p_workspace_id uuid, p_amount integer, p_request_id uuid,
  p_reason text default 'ai_generation'
) returns table(transaction_id uuid, balance_after integer)
language sql set search_path to ''
as $function$
  select * from private.consume_workspace_ai_credits(p_workspace_id, p_amount, p_request_id, p_reason);
$function$;

create or replace function public.refund_workspace_ai_credits(
  p_debit_transaction_id uuid, p_reason text default 'ai_generation_refund'
) returns table(transaction_id uuid, balance_after integer)
language plpgsql security definer set search_path to ''
as $function$
declare
  debit_workspace uuid;
  debit_delta integer;
  debit_user uuid;
  debit_reason text;
  debit_balance integer;
  existing_id uuid;
  existing_balance integer;
  current_balance bigint;
  refund_id uuid;
  refund_amount integer;
begin
  if p_debit_transaction_id is null then
    raise exception 'debit_transaction_required' using errcode = '22023';
  end if;

  select t.workspace_id, t.delta, t.subject_user_id, t.reason, t.balance_after
    into debit_workspace, debit_delta, debit_user, debit_reason, debit_balance
  from public.ai_credit_transactions t
  where t.id = p_debit_transaction_id;

  if debit_workspace is null then
    raise exception 'refundable_debit_not_found' using errcode = '22023';
  end if;

  if debit_delta = 0 and debit_reason like 'unlimited_usage:%' then
    return query select p_debit_transaction_id, debit_balance;
    return;
  end if;

  if debit_delta >= 0 then
    raise exception 'refundable_debit_not_found' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(debit_workspace::text, 0)
  );

  select t.id, t.balance_after
    into existing_id, existing_balance
  from public.ai_credit_transactions t
  where t.reverses_transaction_id = p_debit_transaction_id;

  if existing_id is not null then
    return query select existing_id, existing_balance;
    return;
  end if;

  select coalesce(sum(t.delta), 0)
    into current_balance
  from public.ai_credit_transactions t
  where t.workspace_id = debit_workspace
    and t.subject_user_id is not distinct from debit_user;

  refund_amount := -debit_delta;
  if current_balance + refund_amount > 2147483647 then
    raise exception 'credit_balance_out_of_range' using errcode = '22003';
  end if;

  insert into public.ai_credit_transactions (
    workspace_id, subject_user_id, delta, reason, balance_after, reverses_transaction_id
  ) values (
    debit_workspace, debit_user, refund_amount,
    left(coalesce(nullif(trim(p_reason), ''), 'ai_generation_refund'), 120),
    (current_balance + refund_amount)::integer, p_debit_transaction_id
  ) returning id into refund_id;

  return query select refund_id, (current_balance + refund_amount)::integer;
end;
$function$;

create or replace function public.recover_stale_ai_generation_request(
  p_workspace_id uuid, p_request_id uuid
) returns table(recovered boolean, outcome text)
language plpgsql security definer set search_path to ''
as $function$
declare
  request_status text;
  request_updated_at timestamptz;
  debit_id uuid;
begin
  if p_workspace_id is null or p_request_id is null then
    raise exception 'workspace_and_request_id_required' using errcode = '22023';
  end if;

  select r.status, r.updated_at into request_status, request_updated_at
  from public.ai_generation_requests r
  where r.workspace_id = p_workspace_id and r.request_id = p_request_id
  for update;

  if not found then
    return query select false, 'request_not_found'::text;
    return;
  end if;

  if request_status <> 'pending' then
    return query select false, 'request_not_pending'::text;
    return;
  end if;

  if request_updated_at > now() - interval '5 minutes' then
    return query select false, 'request_not_stale'::text;
    return;
  end if;

  select t.id into debit_id
  from public.ai_credit_transactions t
  where t.workspace_id = p_workspace_id and t.request_id = p_request_id and t.delta < 0
  for update;

  if debit_id is not null then
    perform 1 from public.refund_workspace_ai_credits(
      debit_id, 'ai_generation_stale_request_recovery'
    );
  end if;

  update public.ai_generation_requests
  set status = 'failed',
      credit_transaction_id = debit_id,
      error_code = case when debit_id is null
        then 'stale_request_recovered_no_debit'
        else 'stale_request_recovered_refunded'
      end,
      updated_at = now()
  where workspace_id = p_workspace_id and request_id = p_request_id and status = 'pending';

  return query select true, case when debit_id is null
    then 'stale_request_failed_no_debit'::text
    else 'stale_request_failed_and_refunded'::text
  end;
end;
$function$;

alter table public.ai_credit_transactions enable row level security;
create policy ai_credit_transactions_select on public.ai_credit_transactions
for select to authenticated using (
  (select private.is_platform_admin())
  or (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
    and (subject_user_id is null or subject_user_id = (select auth.uid()))
  )
);

alter table public.ai_generation_requests enable row level security;
create policy deny_browser_roles_ai_generation_requests on public.ai_generation_requests
for all to anon, authenticated using (false) with check (false);

alter table public.workspace_entitlements enable row level security;
create policy workspace_entitlements_member_read on public.workspace_entitlements
for select to authenticated using (
  exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_entitlements.workspace_id
      and m.user_id = (select auth.uid())
      and m.role = any (array['workspace_owner','workspace_admin','workspace_member','workspace_client'])
  ) or (select private.is_platform_admin())
);

alter table public.user_entitlements enable row level security;
create policy user_entitlements_admin_select on public.user_entitlements
for select to authenticated using ((select private.is_platform_admin()));

grant usage on schema auth, private, public to authenticated, service_role;
grant execute on function auth.uid() to authenticated, service_role;
grant execute on function private.is_platform_admin() to authenticated, service_role;
grant execute on function private.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function private.is_workspace_client(uuid, uuid) to authenticated, service_role;
grant execute on function private.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated;
grant execute on function public.consume_workspace_ai_credits(uuid, integer, uuid, text) to authenticated, service_role;
grant execute on function public.refund_workspace_ai_credits(uuid, text) to service_role;
grant execute on function public.recover_stale_ai_generation_request(uuid, uuid) to service_role;

grant select on public.profiles, public.workspaces, public.workspace_members,
  public.ai_credit_transactions, public.workspace_entitlements, public.user_entitlements
  to authenticated;
grant all on public.ai_credit_transactions, public.ai_generation_requests,
  public.workspace_entitlements, public.user_entitlements to service_role;


-- Focused task/media/Storage policy snapshot. Storage API itself is not running
-- inside PGlite; these tables/functions exercise the observed SQL policy logic.
create or replace function private.is_workspace_admin(ws uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role in ('workspace_owner', 'workspace_admin')
  );
$function$;

create table public.ai_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  instruction text not null,
  start_date date,
  end_date date,
  daily_posts integer default 0,
  daily_videos integer default 0,
  platforms text default 'both',
  publishing_mode text default 'automatic',
  status text default 'planning'
    check (status = any (array['planning','running','paused','completed','needs_attention','failed']::text[])),
  progress integer default 0,
  credits_used integer default 0,
  created_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  plan jsonb not null default '{}'::jsonb check (jsonb_typeof(plan) = 'object'),
  error_code text,
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind = any (array['image','video','brief']::text[])),
  storage_key text,
  prompt text,
  created_at timestamptz not null default now(),
  constraint media_assets_storage_key_workspace_prefix
    check (storage_key is null or storage_key like workspace_id::text || '/%') not valid
);

create table public.media_asset_inspections (
  media_id uuid primary key references public.media_assets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  expected_content_type text not null
    check (expected_content_type = any (array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','application/pdf']::text[])),
  expected_size_bytes bigint not null check (expected_size_bytes between 1 and 52428800),
  validation_status text not null default 'pending'
    check (validation_status = any (array['pending','validated','rejected']::text[])),
  detected_content_type text,
  actual_size_bytes bigint,
  validated_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.is_media_content_validated(ws uuid, media uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.media_asset_inspections i
    where i.workspace_id = ws and i.media_id = media and i.validation_status = 'validated'
  );
$function$;

create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text not null,
  owner_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(bucket_id, name)
);

create or replace function storage.foldername(object_name text)
returns text[] language sql immutable
as $function$
  select case
    when cardinality(parts) > 1 then parts[1:cardinality(parts)-1]
    else array[]::text[]
  end
  from (select string_to_array(object_name, '/') as parts) source;
$function$;

create or replace function storage.filename(object_name text)
returns text language sql immutable
as $function$
  select (string_to_array(object_name, '/'))[
    cardinality(string_to_array(object_name, '/'))
  ];
$function$;

alter table public.ai_tasks enable row level security;
create policy ai_tasks_delete on public.ai_tasks
for delete to public using ((select private.is_workspace_admin(workspace_id)));
create policy ai_tasks_insert on public.ai_tasks
for insert to public with check (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
  and (actor_id is null or actor_id = (select auth.uid()))
);
create policy ai_tasks_select on public.ai_tasks
for select to public using (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
);
create policy ai_tasks_update on public.ai_tasks
for update to public using (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
  and actor_id = (select auth.uid())
) with check (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
  and actor_id = (select auth.uid())
);

alter table public.media_assets enable row level security;
create policy media_assets_delete on public.media_assets
for delete to public using ((select private.is_workspace_admin(workspace_id)));
create policy media_assets_insert on public.media_assets
for insert to public with check (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
);
create policy media_assets_select on public.media_assets
for select to public using (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
);
create policy media_assets_update on public.media_assets
for update to public using (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
) with check (
  (select private.is_workspace_member(workspace_id))
  and not (select private.is_workspace_client(workspace_id))
);

alter table public.media_asset_inspections enable row level security;
create policy media_asset_inspections_deny_client_access on public.media_asset_inspections
for all to anon, authenticated using (false) with check (false);

alter table storage.objects enable row level security;
create policy workspace_media_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
);
create policy workspace_media_select on storage.objects
for select to authenticated using (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
  and private.is_media_content_validated(
    ((storage.foldername(name))[1])::uuid,
    ((storage.foldername(name))[2])::uuid
  )
);
create policy workspace_media_update on storage.objects
for update to authenticated using (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
) with check (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'workspace-media','workspace-media',false,52428800,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','application/pdf']::text[]
);

grant execute on function private.is_workspace_admin(uuid) to authenticated, service_role;
grant execute on function private.is_media_content_validated(uuid, uuid) to authenticated, service_role;
grant execute on function storage.foldername(text) to authenticated, service_role;
grant execute on function storage.filename(text) to authenticated, service_role;
grant usage on schema storage to authenticated, service_role;
grant select, insert, update, delete on public.ai_tasks, public.media_assets to authenticated;
grant all on public.ai_tasks, public.media_assets, public.media_asset_inspections to service_role;
grant all on storage.buckets, storage.objects to service_role;
-- PGlite-only grant to exercise Storage RLS predicates as an authenticated role;
-- Supabase Storage API itself is not emulated by this fixture.
grant select, insert, update on storage.objects to authenticated;
