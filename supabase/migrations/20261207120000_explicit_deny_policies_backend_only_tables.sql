-- These tables are backend-only. Explicit deny policies document the intended
-- boundary for browser roles; service_role bypasses RLS and is the only role
-- with table privileges. Do not add browser policies to these tables.
do $$
declare
  t text;
begin
  foreach t in array array['ai_generation_requests','meta_oauth_sessions','social_token_vault']
  loop
    execute format('drop policy if exists %I on public.%I', 'deny_browser_roles_' || t, t);
    execute format(
      'create policy %I on public.%I for all to anon, authenticated using (false) with check (false)',
      'deny_browser_roles_' || t, t
    );
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;
