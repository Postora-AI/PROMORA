create table if not exists private.meta_oauth_sessions (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique check (state_hash ~ '^[0-9a-f]{64}$'),
  actor_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram')),
  candidates_ciphertext text,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meta_oauth_sessions_actor_workspace_idx on private.meta_oauth_sessions (actor_id, workspace_id, created_at desc);
create index if not exists meta_oauth_sessions_expiry_idx on private.meta_oauth_sessions (expires_at);
alter table private.meta_oauth_sessions enable row level security;
revoke all on table private.meta_oauth_sessions from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on table private.meta_oauth_sessions to service_role;
