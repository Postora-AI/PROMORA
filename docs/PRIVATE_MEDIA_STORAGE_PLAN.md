# PROMORA private media storage — staging setup and security gate

Status: Preview migration, API provisioning script, static policy tests, and opt-in live Storage isolation test are committed. Staging inspection found no Storage buckets or custom `storage.objects` policies. Nothing has been created or applied in staging or Production.

## Implemented on the Preview branch

- `scripts/create-private-media-bucket.mjs` provisions `workspace-media` through the Supabase Storage API (not direct SQL). It requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as runtime environment variables, refuses unexpected existing bucket configuration, and never prints the key.
- Bucket configuration is private, 50 MiB maximum object size, with JPEG, PNG, WebP, GIF, MP4, QuickTime, and PDF MIME restrictions.
- Migration: `20261207230000_private_workspace_media_storage.sql` adds tenant-scoped Storage object policies only. It does not write to `storage.buckets` or `storage.objects`.
- Object keys must be `<workspace_uuid>/<media_uuid>/<opaque_filename>`.
- Authenticated SELECT, INSERT, and UPDATE policies require workspace membership and explicitly deny `workspace_client`, matching current `media_assets` access rules.
- No authenticated DELETE policy is created; object cleanup remains a trusted server-side operation.
- Static tests check the bucket setup, tenant policy shape, no-delete rule, and integration test safety gates.
- `tests/integration/supabase-storage-rls.mjs` is an opt-in live test covering Owner/Admin/Member/Client roles, a second tenant, malformed keys, upsert, short-lived signed URLs, and service-role cleanup of its uniquely named temporary object. It creates no users or workspaces.

## Required GitHub Actions secrets for live Storage testing

Add these only in GitHub Settings → Secrets and variables → Actions; never paste values into chat or commit them:

- `SUPABASE_STORAGE_STAGING_URL`
- `SUPABASE_STORAGE_STAGING_ANON_KEY`
- `SUPABASE_STORAGE_STAGING_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_PRODUCTION_PROJECT_REF`
- `SUPABASE_STORAGE_WORKSPACE_A_ID`, `SUPABASE_STORAGE_WORKSPACE_B_ID`
- `SUPABASE_STORAGE_OWNER_A_EMAIL`, `SUPABASE_STORAGE_OWNER_A_PASSWORD`
- `SUPABASE_STORAGE_ADMIN_A_EMAIL`, `SUPABASE_STORAGE_ADMIN_A_PASSWORD`
- `SUPABASE_STORAGE_MEMBER_A_EMAIL`, `SUPABASE_STORAGE_MEMBER_A_PASSWORD`
- `SUPABASE_STORAGE_CLIENT_A_EMAIL`, `SUPABASE_STORAGE_CLIENT_A_PASSWORD`
- `SUPABASE_STORAGE_OWNER_B_EMAIL`, `SUPABASE_STORAGE_OWNER_B_PASSWORD`

The test refuses any project except the fixed isolated staging project `nppeoxaamraysxxrgiak`, refuses the configured Production project, requires five distinct pre-provisioned Auth identities with exact role assignments, and removes its temporary object in a `finally` block. CI reports a skip when any required secret is absent.

## Required before staging apply

1. Provision the bucket through the Storage API in a disposable isolated project, then verify private access and bucket restrictions.
2. Apply the policy migration only after confirming the Storage API created the expected bucket.
3. Run the gated integration test and verify all 11 checks pass.
4. Add actual file-content validation and malware scanning where supported; Storage MIME metadata alone is not proof of file contents.
5. Define asset deletion/orphan cleanup and short-lived signed URL issuance in a trusted Edge Function.
6. Verify `media_assets.storage_key` always matches the validated workspace/media object key before connecting uploads to publishing.

## Do not do yet

Do not run the bucket script against the connected staging project or apply the migration until isolated Storage tests pass. Never put the service-role key in source, chat, browser code, or a committed `.env`. Do not create a public bucket, enable anonymous reads, add authenticated DELETE, or deploy an upload endpoint. The publishing worker remains undeployed.
