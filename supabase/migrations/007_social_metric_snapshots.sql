-- 007_social_metric_snapshots.sql
-- Provider-backed, normalized analytics observations for account and post metrics.
-- Writes are server-only; authenticated workspace collaborators may read only
-- their own workspace's metrics. Client-role members are intentionally excluded.

create table if not exists public.social_metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  content_item_id uuid references public.content_items(id) on delete set null,
  provider text not null check (provider in ('facebook', 'instagram')),
  provider_object_type text not null check (provider_object_type in ('account', 'post')),
  provider_object_id text not null,
  metric_key text not null check (metric_key in (
    'follower_count', 'reach', 'impressions', 'engagement',
    'video_views', 'profile_visits', 'website_clicks',
    'likes', 'comments', 'shares', 'saves', 'replies', 'link_clicks'
  )),
  metric_value numeric(20,4) not null check (metric_value >= 0),
  observed_at timestamptz not null,
  period_start timestamptz,
  period_end timestamptz,
  fetched_at timestamptz not null default now(),
  source_api text not null default 'meta_graph',
  created_at timestamptz not null default now(),
  constraint social_metric_period_valid check (
    (period_start is null and period_end is null)
    or (period_start is not null and period_end is not null and period_end > period_start)
  ),
  constraint social_metric_content_post_only check (
    content_item_id is null or provider_object_type = 'post'
  )
);

alter table public.social_metric_snapshots enable row level security;

-- Never expose provider metric writes to browser roles. The backend ingestion
-- worker uses service_role after validating the connected account and provider.
revoke all on public.social_metric_snapshots from anon, authenticated;
grant select on public.social_metric_snapshots to authenticated;
grant all on public.social_metric_snapshots to service_role;

create policy social_metric_snapshots_select on public.social_metric_snapshots
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and (
      exists (
        select 1
        from public.workspace_members m
        where m.workspace_id = social_metric_snapshots.workspace_id
          and m.user_id = (select auth.uid())
          and m.role in ('workspace_owner', 'workspace_admin', 'workspace_member')
      )
      or exists (
        select 1
        from public.workspaces w
        where w.id = social_metric_snapshots.workspace_id
          and w.owner_id = (select auth.uid())
      )
    )
  );

-- Prevent trusted ingestion code from attaching a provider/account/post metric
-- to a different workspace or to the wrong provider account.
create or replace function public.guard_social_metric_workspace()
returns trigger
language plpgsql
security invoker
set search_path = public
as $body$
begin
  if not exists (
    select 1
    from public.social_accounts a
    where a.id = new.social_account_id
      and a.workspace_id = new.workspace_id
      and a.platform = new.provider
  ) then
    raise exception 'social metric account/workspace/provider mismatch'
      using errcode = '23514';
  end if;

  if new.content_item_id is not null and not exists (
    select 1
    from public.content_items c
    where c.id = new.content_item_id
      and c.workspace_id = new.workspace_id
  ) then
    raise exception 'social metric content/workspace mismatch'
      using errcode = '23514';
  end if;

  return new;
end;
$body$;

drop trigger if exists social_metric_snapshots_guard_workspace on public.social_metric_snapshots;
create trigger social_metric_snapshots_guard_workspace
  before insert or update of workspace_id, social_account_id, content_item_id, provider
  on public.social_metric_snapshots
  for each row
  execute function public.guard_social_metric_workspace();

revoke all on function public.guard_social_metric_workspace() from public, anon, authenticated;

-- Idempotent ingestion: replaying the same provider observation updates its
-- value/fetch timestamp rather than creating duplicate analytics rows.
create unique index if not exists idx_social_metric_snapshots_idempotency
  on public.social_metric_snapshots (
    workspace_id, social_account_id, provider, provider_object_type,
    provider_object_id, metric_key,
    coalesce(period_start, observed_at),
    coalesce(period_end, observed_at),
    source_api
  );

create index if not exists idx_social_metric_snapshots_account_metric_time
  on public.social_metric_snapshots (
    workspace_id, social_account_id, metric_key, observed_at desc
  );

create index if not exists idx_social_metric_snapshots_object_metric_time
  on public.social_metric_snapshots (
    workspace_id, provider, provider_object_type, provider_object_id, metric_key, observed_at desc
  );
