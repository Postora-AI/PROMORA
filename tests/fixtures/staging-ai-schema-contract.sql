-- Sanitized, disposable contract fixture derived from read-only Staging
-- catalog inspection on 17 Dec 2026. This is intentionally not a full clone:
-- no production rows, credentials, secrets, OAuth tokens or unrelated tables.
create schema if not exists private;

create table public.workspaces (
  id uuid primary key,
  name text not null,
  owner_id uuid not null,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id),
  user_id uuid not null,
  role text not null default 'workspace_member'
    check (role in ('workspace_owner','workspace_admin','workspace_member','workspace_client')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table public.ai_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  delta integer not null,
  reason text,
  balance_after integer,
  created_at timestamptz not null default now(),
  request_id uuid,
  reverses_transaction_id uuid references public.ai_credit_transactions(id),
  usage_amount integer,
  subject_user_id uuid
);

create table public.ai_generation_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  request_id uuid not null,
  actor_id uuid not null,
  prompt_hash text not null check (prompt_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','succeeded','failed')),
  result jsonb,
  credit_transaction_id uuid references public.ai_credit_transactions(id),
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, request_id)
);

create table public.workspace_entitlements (
  workspace_id uuid primary key references public.workspaces(id),
  unlimited_credits boolean not null default false,
  feature_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(feature_overrides) = 'object'),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table public.user_entitlements (
  user_id uuid primary key,
  unlimited_credits boolean not null default false,
  feature_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(feature_overrides) = 'object'),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table public.ai_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  instruction text not null,
  start_date date,
  end_date date,
  daily_posts integer default 0,
  daily_videos integer default 0,
  platforms text default 'both',
  publishing_mode text default 'automatic',
  status text default 'planning',
  progress integer default 0,
  credits_used integer default 0,
  created_at timestamptz not null default now(),
  actor_id uuid,
  plan jsonb not null default '{}'::jsonb,
  error_code text,
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  kind text not null,
  storage_key text,
  prompt text,
  created_at timestamptz not null default now()
);

create table public.media_asset_inspections (
  media_id uuid primary key references public.media_assets(id),
  workspace_id uuid not null references public.workspaces(id),
  expected_content_type text not null,
  expected_size_bytes bigint not null,
  validation_status text not null default 'pending',
  detected_content_type text,
  actual_size_bytes bigint,
  validated_at timestamptz,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Exact callable contracts observed in Staging. Bodies are harmless stubs;
-- this fixture tests signatures/schema, not live credit mutation behavior.
create or replace function public.consume_workspace_ai_credits(
  p_workspace_id uuid, p_amount integer, p_request_id uuid, p_reason text default 'ai_generation'
) returns table(transaction_id uuid, balance_after integer)
language sql as $$ select null::uuid, 0::integer where false $$;

create or replace function public.refund_workspace_ai_credits(
  p_debit_transaction_id uuid, p_reason text default 'ai_generation_refund'
) returns table(transaction_id uuid, balance_after integer)
language sql as $$ select null::uuid, 0::integer where false $$;

create or replace function public.recover_stale_ai_generation_request(
  p_workspace_id uuid, p_request_id uuid
) returns table(recovered boolean, outcome text)
language sql as $$ select false, 'fixture_noop'::text $$;
