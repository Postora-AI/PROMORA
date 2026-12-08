-- 004_generation_jobs.sql — server-side AI generation job tracking.
-- Edge Functions (service role) create/update jobs; workspace members may
-- only read their own workspace's jobs. Credits move exclusively through
-- spend_credits / refund_credits (003) with idempotency keys derived from
-- the job's client_request_id, so retries never double-charge or
-- double-refund. Unique (workspace_id, client_request_id) makes client
-- retries safe: the same request always resolves to the same job.

create table if not exists public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('video_clip', 'image_edit', 'stt', 'render')),
  client_request_id text not null check (char_length(btrim(client_request_id)) > 0),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed')),
  provider text,
  provider_job_id text,
  credits_charged int not null default 0 check (credits_charged >= 0),
  credits_refunded boolean not null default false,
  result_asset_id uuid references public.media_assets(id) on delete set null,
  result_meta jsonb not null default '{}'::jsonb,
  error_detail text,
  attempts int not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, client_request_id)
);

create index if not exists generation_jobs_workspace_created_idx
  on public.generation_jobs (workspace_id, created_at desc);

alter table public.generation_jobs enable row level security;

drop policy if exists generation_jobs_member_read on public.generation_jobs;
create policy generation_jobs_member_read on public.generation_jobs
  for select using (public.is_workspace_member(workspace_id) or public.is_platform_admin());

-- No insert/update/delete policies for authenticated: job writes happen
-- only through Edge Functions using the service role (BYPASSRLS).
revoke all on public.generation_jobs from public, anon, authenticated;
grant select on public.generation_jobs to authenticated;
grant all on public.generation_jobs to service_role;

drop trigger if exists generation_jobs_set_updated_at on public.generation_jobs;
create trigger generation_jobs_set_updated_at
  before update on public.generation_jobs
  for each row execute function public.set_updated_at();

-- Media provenance: which provider produced an asset, what it was derived
-- from (image edits / renders), and free-form validated output metadata.
alter table public.media_assets
  add column if not exists provider text,
  add column if not exists source_asset_id uuid references public.media_assets(id) on delete set null,
  add column if not exists meta jsonb not null default '{}'::jsonb;

create index if not exists media_assets_source_idx
  on public.media_assets (source_asset_id);
