create or replace function public.disconnect_meta_social_account(
  p_workspace_id uuid,
  p_social_account_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account_id uuid;
begin
  update public.social_accounts
  set status = 'revoked', token_ref = null
  where id = p_social_account_id
    and workspace_id = p_workspace_id
    and platform in ('facebook', 'instagram')
  returning id into v_account_id;

  if v_account_id is null then
    return false;
  end if;

  delete from public.social_token_vault
  where social_account_id = v_account_id
    and workspace_id = p_workspace_id;

  return true;
end;
$$;

revoke all on function public.disconnect_meta_social_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.disconnect_meta_social_account(uuid, uuid) to service_role;
