-- 005_media_storage_tenant_isolation.sql
-- A media row may only point at an object key rooted in its own workspace.
-- NOT VALID preserves compatibility with pre-existing legacy keys while
-- enforcing the rule for every new row and every updated row.
alter table public.media_assets
  add constraint media_assets_storage_key_workspace_prefix
  check (
    storage_key is null
    or storage_key like (workspace_id::text || '/%')
  ) not valid;

comment on constraint media_assets_storage_key_workspace_prefix on public.media_assets is
  'Private media Storage keys must be prefixed by the owning workspace UUID; legacy rows require migration before validation.';
