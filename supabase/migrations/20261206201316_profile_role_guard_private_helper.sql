-- PROMORA migration 004 — keep role-escalation guard compatible with private RLS helpers
-- Migration 003 removed the legacy public.is_platform_admin() RPC. The profile
-- trigger created by migration 002 must call the replacement private helper.
-- This preserves the trigger's server-side guard without re-exposing an RPC.

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role and not private.is_platform_admin() then
    raise exception 'role changes require a platform administrator' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_profile_role_escalation() from public, anon, authenticated;

comment on function public.prevent_profile_role_escalation() is
  'Server-side profile role escalation guard; checks platform role via private.is_platform_admin().';
