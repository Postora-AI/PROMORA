-- Secure Admin Portal invitations. Public account creation never grants a role.
-- Existing Super Admins may create one-time, email-bound Admin invitations;
-- the invite is consumed only after the invited Auth user verifies their email.
-- A private, transaction-bound authorization row allows only this trusted
-- trigger path to update a profile role when GoTrue has no end-user JWT.
--
-- IMPORTANT: production/staging PROMORA databases keep the platform-role
-- predicate in private.is_platform_admin(), not public.is_platform_admin().
-- Keep all SECURITY DEFINER functions on an empty search_path and qualify
-- every non-catalog object explicitly.

create table if not exists public.admin_role_change_authorizations (
  transaction_id bigint not null,
  user_id uuid not null,
  primary key (transaction_id, user_id)
);
alter table public.admin_role_change_authorizations enable row level security;
revoke all on public.admin_role_change_authorizations from public, anon, authenticated;

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and not private.is_platform_admin()
     and not exists (
       select 1 from public.admin_role_change_authorizations a
       where a.transaction_id = pg_catalog.txid_current() and a.user_id = old.id
     ) then
    raise exception 'role changes require a platform administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_profile_role_escalation() from public, anon, authenticated;

create table if not exists public.platform_admin_invites (
  token_hash bytea primary key,
  email text not null,
  role text not null check (role = 'admin'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.platform_admin_invites enable row level security;
revoke all on public.platform_admin_invites from public, anon, authenticated;

create or replace function public.create_platform_admin_invite(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_token text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin'
  ) then
    raise exception 'Super Admin required to issue invitations' using errcode = '42501';
  end if;
  if p_email is null or pg_catalog.length(pg_catalog.btrim(p_email)) > 254
     or pg_catalog.btrim(p_email) !~* '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$' then
    raise exception 'valid invite email required' using errcode = '22023';
  end if;
  raw_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.platform_admin_invites(token_hash, email, role, created_by, expires_at)
  values (
    extensions.digest(raw_token, 'sha256'),
    pg_catalog.lower(pg_catalog.btrim(p_email)),
    'admin',
    auth.uid(),
    pg_catalog.now() + interval '24 hours'
  );
  return raw_token;
end;
$$;
revoke all on function public.create_platform_admin_invite(text) from public, anon;
grant execute on function public.create_platform_admin_invite(text) to authenticated;

create or replace function public.validate_platform_admin_invite(p_email text, p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admin_invites
    where token_hash = extensions.digest(p_token, 'sha256')
      and email = pg_catalog.lower(pg_catalog.btrim(p_email))
      and role = 'admin'
      and used_at is null
      and expires_at > pg_catalog.now()
  );
$$;
revoke all on function public.validate_platform_admin_invite(text, text) from public;
grant execute on function public.validate_platform_admin_invite(text, text) to anon, authenticated;

create or replace function public.consume_verified_admin_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite_role text;
  invite_hash bytea;
begin
  -- Only react to an already-verified auth identity. Token in user metadata
  -- is not trusted by itself; it must match a server-created, unused, unexpired
  -- email-bound invitation and the profile is server-updated in this trigger.
  if new.email_confirmed_at is null or new.raw_user_meta_data ->> 'promora_admin_invite' is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then
    return new;
  end if;

  invite_hash := extensions.digest(new.raw_user_meta_data ->> 'promora_admin_invite', 'sha256');
  update public.platform_admin_invites
    set used_at = pg_catalog.now()
    where token_hash = invite_hash
      and email = pg_catalog.lower(new.email)
      and role = 'admin'
      and used_at is null
      and expires_at > pg_catalog.now()
    returning role into invite_role;

  if invite_role = 'admin' then
    insert into public.admin_role_change_authorizations(transaction_id, user_id)
      values (pg_catalog.txid_current(), new.id);
    update public.profiles
      set role = 'admin'
      where id = new.id and role = 'user';
    delete from public.admin_role_change_authorizations
      where transaction_id = pg_catalog.txid_current() and user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.consume_verified_admin_invite() from public, anon, authenticated;

drop trigger if exists zz_auth_user_verified_admin_invite on auth.users;
create trigger zz_auth_user_verified_admin_invite
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.consume_verified_admin_invite();
