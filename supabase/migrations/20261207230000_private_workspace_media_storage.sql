-- Tenant-scoped Storage object policies for the private workspace-media bucket.
-- Bucket creation is intentionally handled through the Supabase Storage API;
-- direct SQL writes to storage.buckets/storage.objects are not supported.
-- Preview branch only. Do not apply until bucket creation and isolated tests pass.

begin;

-- Keys must be <workspace UUID>/<media UUID>/<opaque filename>.
-- Existing media_assets policies deny workspace_client access; Storage mirrors
-- that same rule. No authenticated DELETE policy is granted: cleanup is trusted
-- server-side work only.
drop policy if exists workspace_media_select on storage.objects;
create policy workspace_media_select
on storage.objects
for select
to authenticated
using (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
);

drop policy if exists workspace_media_insert on storage.objects;
create policy workspace_media_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
);

-- Storage upsert requires SELECT + INSERT + UPDATE; the UPDATE policy keeps
-- both the old and replacement object inside the same authorized workspace.
drop policy if exists workspace_media_update on storage.objects;
create policy workspace_media_update
on storage.objects
for update
to authenticated
using (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
)
with check (
  bucket_id = 'workspace-media'
  and cardinality(storage.foldername(name)) = 2
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~ '^[A-Za-z0-9][A-Za-z0-9._-]{15,159}$'
  and private.is_workspace_member(((storage.foldername(name))[1])::uuid)
  and not private.is_workspace_client(((storage.foldername(name))[1])::uuid)
);

commit;
