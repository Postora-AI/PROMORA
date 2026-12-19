-- PROMORA: idempotent first-workspace initialization.
-- Existing workspace memberships and user data are preserved. This migration
-- creates a default workspace only for users who do not already belong to one.

create or replace function public.ensure_default_workspace_for_user(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_workspace_id uuid;
  v_name text;
  v_company_name text;
  v_industry text;
begin
  if p_user_id is null then
    raise exception 'user_id_required';
  end if;

  select
    coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
             nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
             'My'),
    nullif(trim(u.raw_user_meta_data ->> 'company_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'industry'), '')
  into v_name, v_company_name, v_industry
  from auth.users u
  where u.id = p_user_id;

  if not found then
    raise exception 'user_not_found';
  end if;

  insert into public.profiles (id, full_name, email)
  select u.id, v_name, u.email
  from auth.users u
  where u.id = p_user_id
  on conflict (id) do nothing;

  -- Preserve any existing membership, including client/team workspaces.
  select wm.workspace_id
    into v_workspace_id
    from public.workspace_members wm
   where wm.user_id = p_user_id
   order by wm.created_at asc
   limit 1;

  if v_workspace_id is null then
    select w.id
      into v_workspace_id
      from public.workspaces w
     where w.owner_id = p_user_id
     order by w.created_at asc
     limit 1;
  end if;

  if v_workspace_id is null then
    insert into public.workspaces (name, owner_id)
    values (coalesce(v_company_name, v_name || '''s Workspace'), p_user_id)
    returning id into v_workspace_id;
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  select v_workspace_id, p_user_id, 'workspace_owner'
  where exists (
    select 1 from public.workspaces w
    where w.id = v_workspace_id and w.owner_id = p_user_id
  )
  on conflict (workspace_id, user_id) do nothing;

  insert into public.subscriptions (workspace_id, plan, status)
  values (v_workspace_id, 'free', 'active')
  on conflict (workspace_id) do nothing;

  insert into public.brand_profiles (workspace_id, business_name, industry)
  values (v_workspace_id, v_company_name, v_industry)
  on conflict (workspace_id) do update
    set business_name = coalesce(nullif(public.brand_profiles.business_name, ''), excluded.business_name),
        industry = coalesce(nullif(public.brand_profiles.industry, ''), excluded.industry);

  -- Only rename an untouched default workspace; never overwrite a user-customized name.
  if v_company_name is not null then
    update public.workspaces
       set name = v_company_name
     where id = v_workspace_id
       and owner_id = p_user_id
       and name = v_name || '''s Workspace';
  end if;

  return v_workspace_id;
end;
$$;

revoke all on function public.ensure_default_workspace_for_user(uuid) from public, anon, authenticated;

create or replace function public.ensure_default_workspace()
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'authentication_required';
  end if;
  return public.ensure_default_workspace_for_user(v_user_id);
end;
$$;

revoke all on function public.ensure_default_workspace() from public, anon;
grant execute on function public.ensure_default_workspace() to authenticated;

create or replace function public.handle_new_auth_user_workspace()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.ensure_default_workspace_for_user(new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_workspace on auth.users;
create trigger on_auth_user_created_workspace
  after insert on auth.users
  for each row execute function public.handle_new_auth_user_workspace();

revoke all on function public.handle_new_auth_user_workspace() from public, anon, authenticated;
