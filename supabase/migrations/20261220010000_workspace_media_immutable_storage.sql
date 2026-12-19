-- Prevent authenticated workspace members from overwriting validated media objects.
-- Uploads are issued through media-storage as one-time signed upload URLs; the
-- Edge Function uses the service role for validation and signed downloads.
-- No browser UPDATE policy is required. Removing this policy leaves the existing
-- workspace_media_insert and workspace_media_select rules unchanged.
--
-- This migration is intentionally narrow: it only removes the authenticated
-- UPDATE policy that was scoped to the private workspace-media bucket.
drop policy if exists workspace_media_update on storage.objects;
