-- Dropbox refresh tokens are stored only in Supabase Vault.
-- Access to these RPCs is restricted to the service role; browser clients
-- receive only short-lived access tokens.
-- Timestamped filename avoids collisions with other independently authored 008 migrations.
create or replace function public.save_dropbox_refresh_token(p_user_id uuid, p_refresh_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare secret_name text := 'promora_dropbox_refresh_' || p_user_id::text;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then raise exception 'service_role_required'; end if;
  if p_user_id is null or p_refresh_token is null or length(p_refresh_token) < 20 or length(p_refresh_token) > 8192 then raise exception 'invalid_dropbox_refresh_token'; end if;
  delete from vault.secrets where name = secret_name;
  perform vault.create_secret(p_refresh_token, secret_name, 'PROMORA Dropbox OAuth refresh token for user ' || p_user_id::text);
  return true;
end; $$;
create or replace function public.get_dropbox_refresh_token(p_user_id uuid)
returns table(refresh_token text) language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then raise exception 'service_role_required'; end if;
  if p_user_id is null then raise exception 'invalid_user'; end if;
  return query select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'promora_dropbox_refresh_' || p_user_id::text limit 1;
end; $$;
create or replace function public.delete_dropbox_refresh_token(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then raise exception 'service_role_required'; end if;
  if p_user_id is null then raise exception 'invalid_user'; end if;
  delete from vault.secrets where name = 'promora_dropbox_refresh_' || p_user_id::text;
  return true;
end; $$;
revoke all on function public.save_dropbox_refresh_token(uuid,text) from public, anon, authenticated;
revoke all on function public.get_dropbox_refresh_token(uuid) from public, anon, authenticated;
revoke all on function public.delete_dropbox_refresh_token(uuid) from public, anon, authenticated;
grant execute on function public.save_dropbox_refresh_token(uuid,text) to service_role;
grant execute on function public.get_dropbox_refresh_token(uuid) to service_role;
grant execute on function public.delete_dropbox_refresh_token(uuid) to service_role;
