-- PROMORA initial schema (foundation)
-- Apply in Supabase SQL Editor or via `supabase db push` after creating a project.
-- Tenant isolation: every workspace-owned row carries workspace_id; RLS restricts
-- access to members of that workspace. Admin roles live in `profiles.role`.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'user'
    check (role in ('super_admin','admin','user','workspace_owner','workspace_member')),
  created_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'workspace_member'
    check (role in ('workspace_owner','workspace_member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.brand_profiles (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  business_name text, website text, industry text, description text,
  target_audience text, location text, preferred_language text,
  brand_tone text, brand_colors text, products_services text,
  marketing_objectives text, content_preferences text,
  updated_at timestamptz not null default now()
);

-- Social accounts: store ONLY encrypted token references — never raw passwords,
-- and never long-lived tokens in the browser. Encrypt at the app/server tier
-- (e.g. envelope encryption) before writing token_ref.
create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null check (platform in ('facebook','instagram','youtube','tiktok','linkedin','pinterest')),
  external_account_id text not null,
  display_name text,
  token_ref text,               -- encrypted reference managed server-side
  token_expires_at timestamptz,
  publishing_mode text not null default 'automatic' check (publishing_mode in ('automatic','approval_required')),
  status text not null default 'connected' check (status in ('connected','expired','revoked','error')),
  created_at timestamptz not null default now(),
  unique (workspace_id, platform, external_account_id)
);

create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text, caption text, hashtags text,
  platform text not null default 'both',
  content_type text not null default 'post' check (content_type in ('post','video','reel')),
  status text not null default 'draft'
    check (status in ('draft','pending_approval','scheduled','publishing','published','failed')),
  scheduled_at timestamptz,
  publishing_mode text not null default 'automatic',
  media_asset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('image','video','brief')),
  storage_key text,             -- Cloudflare R2 key
  prompt text,
  created_at timestamptz not null default now()
);

alter table public.content_items
  add constraint content_items_media_fk
  foreign key (media_asset_id) references public.media_assets(id) on delete set null;

create table if not exists public.publishing_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  content_id uuid references public.content_items(id) on delete cascade,
  social_account_id uuid references public.social_accounts(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  error_detail text,
  attempts int not null default 0,
  run_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  instruction text not null,
  start_date date, end_date date,
  daily_posts int default 0, daily_videos int default 0,
  platforms text default 'both',
  publishing_mode text default 'automatic',
  status text default 'planning' check (status in ('planning','running','paused','completed','needs_attention')),
  progress int default 0,
  credits_used int default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  delta int not null,            -- negative = spend, positive = grant/refund
  reason text,
  balance_after int,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  plan text not null default 'free',
  status text not null default 'active',
  gateway_customer_ref text,     -- payment provider reference (no card data)
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  kind text, title text, body text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text,
  workspace_id uuid references public.workspaces(id) on delete set null,
  action text not null, target text,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.brand_profiles enable row level security;
alter table public.social_accounts enable row level security;
alter table public.content_items enable row level security;
alter table public.media_assets enable row level security;
alter table public.publishing_jobs enable row level security;
alter table public.ai_tasks enable row level security;
alter table public.ai_credit_transactions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid())
      or exists (select 1 from public.workspaces w
                 where w.id = ws and w.owner_id = auth.uid());
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role in ('super_admin','admin'));
$$;

-- profiles: own row, or platform admins
drop policy if exists profiles_own on public.profiles;
create policy profiles_own on public.profiles
  for all using (id = auth.uid() or public.is_platform_admin())
  with check (id = auth.uid() or public.is_platform_admin());

-- workspaces: members/owner (admins read all via separate policy below)
drop policy if exists workspaces_member on public.workspaces;
create policy workspaces_member on public.workspaces
  for all using (public.is_workspace_member(id)) with check (owner_id = auth.uid());

drop policy if exists workspaces_admin_read on public.workspaces;
create policy workspaces_admin_read on public.workspaces
  for select using (public.is_platform_admin());

drop policy if exists members_member on public.workspace_members;
create policy members_member on public.workspace_members
  for all using (public.is_workspace_member(workspace_id) or user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id));

-- Workspace-scoped tables: member access only (tokens stay server-managed;
-- still restrict social_accounts reads to owners/admins at the API tier).
do $$
declare t text;
begin
  foreach t in array array['brand_profiles','social_accounts','content_items','media_assets',
                          'publishing_jobs','ai_tasks','ai_credit_transactions','subscriptions','notifications']
  loop
    execute format('drop policy if exists %1$s_workspace on public.%1$s', t);
    execute format('create policy %1$s_workspace on public.%1$s for all
      using (public.is_workspace_member(workspace_id))
      with check (public.is_workspace_member(workspace_id))', t);
  end loop;
end $$;

-- audit_logs: platform admins read; inserts happen server-side (service role bypasses RLS)
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs
  for select using (public.is_platform_admin());
