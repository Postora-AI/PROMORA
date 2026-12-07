# PROMORA private media storage — staging setup and security gate

Status: Preview migration and static policy tests are committed. Staging inspection found no Storage buckets or custom `storage.objects` policies. The migration has **not** been applied to staging or Production.

## Implemented on the Preview branch

- Migration: `20261207230000_private_workspace_media_storage.sql`.
- Creates/updates only a **private** `workspace-media` bucket (50 MiB object limit; JPEG, PNG, WebP, GIF, MP4, QuickTime, and PDF MIME allowlist).
- Requires object keys in the form `<workspace_uuid>/<media_uuid>/<opaque_filename>`.
- Authenticated SELECT, INSERT, and UPDATE policies require workspace membership and explicitly deny `workspace_client`, matching current `media_assets` access rules.
- No authenticated DELETE policy is created; object cleanup remains a trusted server-side operation.
- Static policy contract tests are included in `test:security`.

## Required before staging apply

1. Run the migration on an isolated disposable Supabase project with the same Storage extension/schema and verify bucket privacy, allowed MIME/size behavior, and all four roles.
2. Test cross-workspace read/write denial, malformed key rejection, Client denial, Member/Owner/Admin upload and download, and upsert (SELECT + UPDATE).
3. Add actual file-content validation and malware scanning where supported; Storage MIME metadata alone is not proof of file contents.
4. Define asset deletion/orphan cleanup and short-lived signed URL issuance in a trusted Edge Function.
5. Verify the `media_assets.storage_key` value always matches the validated workspace/media object key before connecting uploads to publishing.

## Do not do yet

Do not apply this migration to the connected staging project until isolated Storage tests pass. Do not create a public bucket, enable anonymous reads, expose `service_role`, add authenticated DELETE, or deploy an upload endpoint. The publishing worker remains undeployed.
