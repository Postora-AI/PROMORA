-- PROMORA migration 005 — four-tier workspace RBAC and client review isolation
-- Forward-only. Apply first to the isolated postora-ai-rls-test project and run
-- the disposable PGlite suite before any production consideration.
--
-- Workspace roles are stored ONLY in workspace_members.role. profiles.role
-- remains a separate platform-wide authorization field.

alter table public.workspace_members
  drop constraint if exists workspace_members_role_check;
alter table public.workspace_members
  add constraint workspace_members_role_check
  check (role in ('workspace_owner', 'workspace_admin', 'workspace_member', 'workspace_client'));

create or replace function private.is_workspace_admin(ws uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role in ('workspace_owner', 'workspace_admin')
  ) or exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select auth.uid())
  );
$$;

create or replace function private.is_workspace_client(ws uuid, member_id uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = member_id
      and m.role = 'workspace_client'
  );
$$;

-- Owners may assign any workspace role. Admins may manage only Member/Client;
-- they cannot appoint, edit, or remove Owners or Admins.
create or replace function private.can_manage_workspace_member(ws uuid, target_role text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_workspace_owner(ws)
    or (
      private.is_workspace_admin(ws)
      and target_role in ('workspace_member', 'workspace_client')
      and not private.is_workspace_owner(ws)
    );
$$;

alter table public.content_items
  add constraint content_items_workspace_id_id_key unique (workspace_id, id);

create table public.client_content_assignments (
  workspace_id uuid not null,
  content_item_id uuid not null,
  client_user_id uuid not null,
  assigned_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (content_item_id, client_user_id),
  constraint client_assignment_content_fk
    foreign key (workspace_id, content_item_id)
    references public.content_items(workspace_id, id) on delete cascade,
  constraint client_assignment_member_fk
    foreign key (workspace_id, client_user_id)
    references public.workspace_members(workspace_id, user_id) on delete cascade
);

create index client_content_assignments_client_idx
  on public.client_content_assignments(workspace_id, client_user_id);

create table public.content_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  content_item_id uuid not null,
  client_user_id uuid not null,
  decision text not null check (decision in ('approved', 'changes_requested')),
  feedback text,
  created_at timestamptz not null default now(),
  constraint content_reviews_content_fk
    foreign key (workspace_id, content_item_id)
    references public.content_items(workspace_id, id) on delete cascade,
  constraint content_reviews_member_fk
    foreign key (workspace_id, client_user_id)
    references public.workspace_members(workspace_id, user_id) on delete cascade
);

create index content_reviews_workspace_created_idx
  on public.content_reviews(workspace_id, created_at desc);
create index content_reviews_client_idx
  on public.content_reviews(workspace_id, client_user_id, created_at desc);

create or replace function private.can_client_access_content(content_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_content_assignments a
    join public.workspace_members m
      on m.workspace_id = a.workspace_id
     and m.user_id = a.client_user_id
     and m.role = 'workspace_client'
    where a.content_item_id = content_id
      and a.client_user_id = (select auth.uid())
  );
$$;

create or replace function private.can_client_review_content(ws uuid, content_id uuid, client_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select client_id = (select auth.uid())
    and private.is_workspace_client(ws, client_id)
    and exists (
      select 1 from public.client_content_assignments a
      where a.workspace_id = ws
        and a.content_item_id = content_id
        and a.client_user_id = client_id
    );
$$;

revoke all on function private.is_workspace_admin(uuid) from public, anon;
revoke all on function private.is_workspace_client(uuid, uuid) from public, anon;
revoke all on function private.can_manage_workspace_member(uuid, text) from public, anon;
revoke all on function private.can_client_access_content(uuid) from public, anon;
revoke all on function private.can_client_review_content(uuid, uuid, uuid) from public, anon;
grant execute on function private.is_workspace_admin(uuid) to authenticated;
grant execute on function private.is_workspace_client(uuid, uuid) to authenticated;
grant execute on function private.can_manage_workspace_member(uuid, text) to authenticated;
grant execute on function private.can_client_access_content(uuid) to authenticated;
grant execute on function private.can_client_review_content(uuid, uuid, uuid) to authenticated;

-- Membership directory: clients can see their own membership row only.
drop policy if exists workspace_members_select on public.workspace_members;
create policy workspace_members_select on public.workspace_members
  for select using (
    (
      (select private.is_workspace_member(workspace_id))
      and not (select private.is_workspace_client(workspace_id))
    )
    or user_id = (select auth.uid())
    or (select private.is_platform_admin())
  );

drop policy if exists workspace_members_insert on public.workspace_members;
create policy workspace_members_insert on public.workspace_members
  for insert with check (
    (select private.can_manage_workspace_member(workspace_id, role))
  );

drop policy if exists workspace_members_update on public.workspace_members;
create policy workspace_members_update on public.workspace_members
  for update
  using ((select private.can_manage_workspace_member(workspace_id, role)))
  with check ((select private.can_manage_workspace_member(workspace_id, role)));

drop policy if exists workspace_members_delete on public.workspace_members;
create policy workspace_members_delete on public.workspace_members
  for delete using (
    (select private.can_manage_workspace_member(workspace_id, role))
  );

-- Content: Owner/Admin/Member collaborate; Client reads only explicitly assigned items.
drop policy if exists content_items_select on public.content_items;
create policy content_items_select on public.content_items
  for select using (
    (
      (select private.is_workspace_member(workspace_id))
      and not (select private.is_workspace_client(workspace_id))
    )
    or (select private.can_client_access_content(id))
  );

drop policy if exists content_items_insert on public.content_items;
create policy content_items_insert on public.content_items
  for insert with check (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );

drop policy if exists content_items_update on public.content_items;
create policy content_items_update on public.content_items
  for update
  using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  )
  with check (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );

drop policy if exists content_items_delete on public.content_items;
create policy content_items_delete on public.content_items
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- Brand settings: Admin receives operational management; Member is read-only.
drop policy if exists brand_profiles_select on public.brand_profiles;
create policy brand_profiles_select on public.brand_profiles
  for select using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists brand_profiles_insert on public.brand_profiles;
create policy brand_profiles_insert on public.brand_profiles
  for insert with check ((select private.is_workspace_admin(workspace_id)));
drop policy if exists brand_profiles_update on public.brand_profiles;
create policy brand_profiles_update on public.brand_profiles
  for update using ((select private.is_workspace_admin(workspace_id)))
  with check ((select private.is_workspace_admin(workspace_id)));
drop policy if exists brand_profiles_delete on public.brand_profiles;
create policy brand_profiles_delete on public.brand_profiles
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- Social account metadata is visible to Owner/Admin/Member, but manageable only
-- by Owner/Admin. Existing column-level revocation keeps token_ref inaccessible.
drop policy if exists social_accounts_select on public.social_accounts;
create policy social_accounts_select on public.social_accounts
  for select using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists social_accounts_insert on public.social_accounts;
create policy social_accounts_insert on public.social_accounts
  for insert with check ((select private.is_workspace_admin(workspace_id)));
drop policy if exists social_accounts_update on public.social_accounts;
create policy social_accounts_update on public.social_accounts
  for update using ((select private.is_workspace_admin(workspace_id)))
  with check ((select private.is_workspace_admin(workspace_id)));
drop policy if exists social_accounts_delete on public.social_accounts;
create policy social_accounts_delete on public.social_accounts
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- Media assets follow content collaboration, but are hidden from Clients.
drop policy if exists media_assets_select on public.media_assets;
create policy media_assets_select on public.media_assets
  for select using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists media_assets_insert on public.media_assets;
create policy media_assets_insert on public.media_assets
  for insert with check (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists media_assets_update on public.media_assets;
create policy media_assets_update on public.media_assets
  for update using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  )
  with check (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists media_assets_delete on public.media_assets;
create policy media_assets_delete on public.media_assets
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- Publishing jobs can be inspected by internal workspace staff. Only Owner/Admin
-- can create or mutate jobs; Client approvals are stored separately as reviews.
drop policy if exists publishing_jobs_select on public.publishing_jobs;
create policy publishing_jobs_select on public.publishing_jobs
  for select using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists publishing_jobs_insert on public.publishing_jobs;
create policy publishing_jobs_insert on public.publishing_jobs
  for insert with check ((select private.is_workspace_admin(workspace_id)));
drop policy if exists publishing_jobs_update on public.publishing_jobs;
create policy publishing_jobs_update on public.publishing_jobs
  for update using ((select private.is_workspace_admin(workspace_id)))
  with check ((select private.is_workspace_admin(workspace_id)));
drop policy if exists publishing_jobs_delete on public.publishing_jobs;
create policy publishing_jobs_delete on public.publishing_jobs
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- AI work is available to Owner/Admin/Member, never to Client.
drop policy if exists ai_tasks_select on public.ai_tasks;
create policy ai_tasks_select on public.ai_tasks
  for select using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists ai_tasks_insert on public.ai_tasks;
create policy ai_tasks_insert on public.ai_tasks
  for insert with check (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists ai_tasks_update on public.ai_tasks;
create policy ai_tasks_update on public.ai_tasks
  for update using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  )
  with check (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );
drop policy if exists ai_tasks_delete on public.ai_tasks;
create policy ai_tasks_delete on public.ai_tasks
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- Credit ledger is readable by internal workspace staff only; no client writes.
drop policy if exists ai_credit_transactions_select on public.ai_credit_transactions;
create policy ai_credit_transactions_select on public.ai_credit_transactions
  for select using (
    (select private.is_workspace_member(workspace_id))
    and not (select private.is_workspace_client(workspace_id))
  );

-- Subscription visibility remains Owner-only; no client writes.
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
  for select using ((select private.is_workspace_owner(workspace_id)));

-- Client assignments are administered by Owner/Admin; clients see only their own.
alter table public.client_content_assignments enable row level security;
revoke all on table public.client_content_assignments from anon, authenticated;
grant select, insert, update, delete on table public.client_content_assignments to authenticated;
grant all on table public.client_content_assignments to service_role;

create policy client_assignments_select on public.client_content_assignments
  for select using (
    (select private.is_workspace_admin(workspace_id))
    or client_user_id = (select auth.uid())
  );
create policy client_assignments_insert on public.client_content_assignments
  for insert with check (
    (select private.is_workspace_admin(workspace_id))
    and assigned_by = (select auth.uid())
    and (select private.is_workspace_client(workspace_id, client_user_id))
  );
create policy client_assignments_update on public.client_content_assignments
  for update using ((select private.is_workspace_admin(workspace_id)))
  with check (
    (select private.is_workspace_admin(workspace_id))
    and (select private.is_workspace_client(workspace_id, client_user_id))
  );
create policy client_assignments_delete on public.client_content_assignments
  for delete using ((select private.is_workspace_admin(workspace_id)));

-- Client reviews are append-only for clients. Owner/Admin/Member can read the
-- workspace review queue; only the assigned Client can submit a review.
alter table public.content_reviews enable row level security;
revoke all on table public.content_reviews from anon, authenticated;
grant select, insert on table public.content_reviews to authenticated;
grant all on table public.content_reviews to service_role;

create policy content_reviews_select on public.content_reviews
  for select using (
    (
      (select private.is_workspace_member(workspace_id))
      and not (select private.is_workspace_client(workspace_id))
    )
    or client_user_id = (select auth.uid())
  );
create policy content_reviews_insert on public.content_reviews
  for insert with check (
    (select private.can_client_review_content(workspace_id, content_item_id, client_user_id))
  );

comment on column public.workspace_members.role is
  'Workspace RBAC: workspace_owner, workspace_admin, workspace_member, workspace_client. Separate from profiles.role.';
comment on table public.client_content_assignments is
  'Explicit per-content visibility grants for Client members; only Owner/Admin can manage assignments.';
comment on table public.content_reviews is
  'Append-only client review decisions for explicitly assigned content; does not itself publish content.';
