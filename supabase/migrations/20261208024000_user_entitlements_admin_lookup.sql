-- Per-user feature overrides and safe admin email lookup.
create table if not exists public.user_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  unlimited_credits boolean not null default false,
  feature_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(feature_overrides) = 'object'),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.user_entitlements enable row level security;
revoke all on public.user_entitlements from anon, authenticated;
drop policy if exists user_entitlements_admin_select on public.user_entitlements;
create policy user_entitlements_admin_select on public.user_entitlements
  for select to authenticated using ((select private.is_platform_admin()));

create or replace function private.admin_find_user_by_email(p_email text)
returns table(user_id uuid, email text, full_name text, primary_workspace_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
declare v_user_id uuid;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if p_email is null or length(trim(p_email)) < 3 or length(trim(p_email)) > 320 then
    raise exception 'valid_email_required' using errcode = '22023';
  end if;
  select u.id, lower(u.email) into v_user_id, email
  from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
  if v_user_id is null then return; end if;
  user_id := v_user_id;
  select p.full_name into full_name from public.profiles p where p.id = v_user_id;
  select w.id into primary_workspace_id
  from public.workspaces w
  where w.owner_id = v_user_id
  order by w.created_at asc limit 1;
  if primary_workspace_id is null then
    select m.workspace_id into primary_workspace_id
    from public.workspace_members m
    where m.user_id = v_user_id
    order by m.created_at asc limit 1;
  end if;
  return next;
end;
$$;

create or replace function private.admin_set_user_entitlements(
  p_user_id uuid, p_unlimited_credits boolean, p_feature_overrides jsonb
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;
  if p_user_id is null or p_unlimited_credits is null or p_feature_overrides is null
     or jsonb_typeof(p_feature_overrides) <> 'object' then
    raise exception 'invalid_user_entitlements' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(p_feature_overrides) e
    where jsonb_typeof(e.value) <> 'boolean'
  ) then
    raise exception 'feature_overrides_must_be_boolean' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  insert into public.user_entitlements(user_id,unlimited_credits,feature_overrides,updated_by,updated_at)
  values (p_user_id,p_unlimited_credits,p_feature_overrides,auth.uid(),now())
  on conflict (user_id) do update set
    unlimited_credits=excluded.unlimited_credits,
    feature_overrides=excluded.feature_overrides,
    updated_by=excluded.updated_by, updated_at=excluded.updated_at;
  insert into public.audit_logs(actor_id,actor_role,action,target)
  values (auth.uid(),'platform_admin','user_entitlements_updated',p_user_id::text);
end;
$$;

create or replace function public.admin_find_user_by_email(p_email text)
returns table(user_id uuid,email text,full_name text,primary_workspace_id uuid)
language sql stable security invoker set search_path = ''
as $$ select * from private.admin_find_user_by_email(p_email); $$;
create or replace function public.admin_set_user_entitlements(
  p_user_id uuid,p_unlimited_credits boolean,p_feature_overrides jsonb
) returns void language sql security invoker set search_path = ''
as $$ select private.admin_set_user_entitlements(p_user_id,p_unlimited_credits,p_feature_overrides); $$;

revoke all on function private.admin_find_user_by_email(text) from public, anon;
revoke all on function private.admin_set_user_entitlements(uuid,boolean,jsonb) from public, anon;
grant execute on function private.admin_find_user_by_email(text) to authenticated;
grant execute on function private.admin_set_user_entitlements(uuid,boolean,jsonb) to authenticated;
revoke all on function public.admin_find_user_by_email(text) from public, anon;
revoke all on function public.admin_set_user_entitlements(uuid,boolean,jsonb) from public, anon;
grant execute on function public.admin_find_user_by_email(text) to authenticated;
grant execute on function public.admin_set_user_entitlements(uuid,boolean,jsonb) to authenticated;

create or replace function private.user_feature_enabled(
  p_user_id uuid,p_workspace_id uuid,p_feature text,p_plan_default boolean default true
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select (u.feature_overrides ->> p_feature)::boolean
     from public.user_entitlements u where u.user_id=p_user_id
       and u.feature_overrides ? p_feature),
    (select (w.feature_overrides ->> p_feature)::boolean
     from public.workspace_entitlements w where w.workspace_id=p_workspace_id
       and w.feature_overrides ? p_feature),
    p_plan_default
  );
$$;
revoke all on function private.user_feature_enabled(uuid,uuid,text,boolean) from public, anon;
grant execute on function private.user_feature_enabled(uuid,uuid,text,boolean) to authenticated, service_role;
