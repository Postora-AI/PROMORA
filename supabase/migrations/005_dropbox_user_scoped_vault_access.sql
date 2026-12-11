-- Dropbox Vault RPCs are user-scoped: authenticated users may only access their own token.
-- service_role remains available for trusted server-side maintenance.
create or replace function public.save_dropbox_refresh_token(p_user_id uuid, p_refresh_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare secret_name text := 'promora_dropbox_refresh_' || p_user_id::text;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role'
     and auth.uid() is distinct from p_user_id then
    raise exception 'dropbox_user_scope_violation';
  end if;
  if p_user_id is null or p_refresh_token is null or length(p_refresh_token) < 20 or length(p_refresh_token) > 8192 then
    raise exception 'invalid_dropbox_refresh_token';
  end if;
  delete from vault.secrets where name = secret_name;
  perform vault.create_secret(p_refresh_token, secret_name, 'PROMORA Dropbox OAuth refresh token for user ' || p_user_id::text);
  return true;
end; $$;
create or replace function public.get_dropbox_refresh_token(p_user_id uuid)
returns table(refresh_token text) language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role'
     and auth.uid() is distinct from p_user_id then
    raise exception 'dropbox_user_scope_violation';
  end if;
  if p_user_id is null then raise exception 'invalid_user'; end if;
  return query select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'promora_dropbox_refresh_' || p_user_id::text limit 1;
end; $$;
create or replace function public.delete_dropbox_refresh_token(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role'
     and auth.uid() is distinct from p_user_id then
    raise exception 'dropbox_user_scope_violation';
  end if;
  if p_user_id is null then raise exception 'invalid_user'; end if;
  delete from vault.secrets where name = 'promora_dropbox_refresh_' || p_user_id::text;
  return true;
end; $$;
revoke all on function public.save_dropbox_refresh_token(uuid,text) from public, anon;
revoke all on function public.get_dropbox_refresh_token(uuid) from public, anon;
revoke all on function public.delete_dropbox_refresh_token(uuid) from public, anon;
grant execute on function public.save_dropbox_refresh_token(uuid,text) to authenticated, service_role;
grant execute on function public.get_dropbox_refresh_token(uuid) to authenticated, service_role;
grant execute on function public.delete_dropbox_refresh_token(uuid) to authenticated, service_role;
