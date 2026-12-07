# PROMORA private media storage — staging setup and security gate

Status: Preview migration, API provisioning script, and static policy tests are committed. Staging inspection found no Storage buckets or custom `storage.objects` policies. Nothing has been created or applied in staging or Production.

## Implemented on the Preview branch

- `scripts/create-private-media-bucket.mjs` provisions `workspace-media` through the Supabase Storage API (not direct SQL). It requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as runtime environment variables, refuses unexpected existing bucket configuration, and never prints the key.
- Bucket configuration is private, 50 MiB maximum object size, with JPEG, PNG, WebP, GIF, MP4, QuickTime, and PDF MIME restrictions.
- Migration: `20261207230000_private_workspace_media_storage.sql` adds tenant-scoped Storage object policies only. It does not write to `storage.buckets` or `storage.objects`.
- Object keys must be `<workspace_uuid>/<media_uuid>/<opaque_filename>`.
- Authenticated SELECT, INSERT, and UPDATE policies require workspace membership and explicitly deny `workspace_client`, matching current `media_assets` access rules.
- No authenticated DELETE policy is created; object cleanup remains a trusted server-side operation.
- Static policy contract tests are included in `test:security`.

## Required before staging apply

1. Provision the bucket through the Storage API in an isolated disposable Supabase project, then verify private access and bucket restrictions.
2. Apply the policy migration only after confirming the Storage API created the expected bucket.
3. Test cross-workspace read/write denial, malformed key rejection, Client denial, Member/Owner/Admin upload and download, and upsert (SELECT + UPDATE).
4. Add actual file-content validation and malware scanning where supported; Storage MIME metadata alone is not proof of file contents.
5. Define asset deletion/orphan cleanup and short-lived signed URL issuance in a trusted Edge Function.
6. Verify `media_assets.storage_key` always matches the validated workspace/media object key before connecting uploads to publishing.

## Do not do yet

Do not run the bucket script against the connected staging project or apply the migration until isolated Storage tests pass. Never put the service-role key in source, chat, browser code, or a committed `.env`. Do not create a public bucket, enable anonymous reads, add authenticated DELETE, or deploy an upload endpoint. The publishing worker remains undeployed.
