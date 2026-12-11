create or replace function public.save_meta_social_account(
  p_workspace_id uuid,
  p_platform text,
  p_external_account_id text,
  p_display_name text,
  p_encrypted_token text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account_id uuid;
  v_vault_id uuid;
begin
  if p_platform not in ('facebook', 'instagram')
     or p_external_account_id !~ '^[0-9]{1,32}$'
     or length(p_encrypted_token) < 40
     or length(p_encrypted_token) > 90000 then
    raise exception 'invalid_meta_account_payload';
  end if;

  insert into public.social_accounts (
    workspace_id, platform, external_account_id, display_name,
    publishing_mode, status, token_expires_at
  ) values (
    p_workspace_id, p_platform, p_external_account_id,
    left(coalesce(nullif(p_display_name, ''), 'Meta account'), 160),
    'approval_required', 'connected', null
  )
  on conflict (workspace_id, platform, external_account_id)
  do update set display_name = excluded.display_name,
    publishing_mode = excluded.publishing_mode, status = 'connected',
    token_expires_at = null
  returning id into v_account_id;

  insert into public.social_token_vault (social_account_id, workspace_id, encrypted_token)
  values (v_account_id, p_workspace_id, p_encrypted_token)
  on conflict (social_account_id)
  do update set encrypted_token = excluded.encrypted_token, updated_at = now()
  returning id into v_vault_id;

  update public.social_accounts set token_ref = v_vault_id::text
  where id = v_account_id and workspace_id = p_workspace_id;
  return v_account_id;
end;
$$;

revoke all on function public.save_meta_social_account(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.save_meta_social_account(uuid, text, text, text, text) to service_role;
