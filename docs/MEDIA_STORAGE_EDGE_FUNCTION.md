# Private media Edge Function contract

Status: implemented in Preview source only; not deployed to Supabase staging or Production.

Function: `media-storage` (`verify_jwt=true`).

## Actions

- `create_upload`: requires a valid Supabase user JWT, Owner/Admin/Member membership in the supplied workspace, a supported `media_assets.kind` and MIME pair, and a declared size from 1 byte through 50 MiB. The function creates the media row through the caller's RLS-scoped client, generates both UUID path segments server-side, and issues a one-time signed upload URL with upsert disabled.
- `create_download`: requires the same authenticated non-Client workspace membership. It reads the media row through the caller's RLS-scoped client, checks that the object key is rooted under the exact workspace and media UUIDs, and issues a 60-second signed download URL.

## Security boundaries

- The service-role key is used only inside the Edge Function for Storage signing and rollback of a metadata row if signing fails. It is never returned.
- Browser input cannot choose the storage key, bucket, media UUID, or signed URL expiry.
- The bucket remains private. The Storage object RLS migration is still a required defense-in-depth gate before rollout.
- No authenticated delete action is exposed.
- The signed upload URL is a bearer capability; anyone possessing it can upload to that one object until expiry. Supabase's signed upload URLs are valid for up to two hours. Keep them out of logs and analytics.
- Declared MIME and size are preflight checks, not proof of file contents. The bucket enforces configured MIME/size metadata, but MIME spoofing/content sniffing and malware scanning are not implemented. Do not pass user media to a publishing provider until server-side content inspection is added.
- Abandoned metadata rows/objects need a separate trusted cleanup process.

## Required next gates

1. Run the static security suite and Preview build on this commit.
2. Provision the private bucket only after the isolated Storage fixtures and live tests are ready.
3. Apply the Storage RLS migration to isolated staging, then execute all live Storage assertions.
4. Add file signature/content inspection and cleanup.
5. Implement a private scheduled publishing worker that reads media only after rechecking workspace, approval, connected account, and current lease. No worker is deployed and no provider post is sent by this change.
