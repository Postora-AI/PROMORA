# Private media Edge Function contract

Status: implemented in Preview source only; not deployed to Supabase staging or Production.

Function: `media-storage` (`verify_jwt=true`).

## Actions

- `create_upload`: requires a valid Supabase user JWT, Owner/Admin/Member membership in the supplied workspace, a supported `media_assets.kind` and MIME pair, and a declared size from 1 byte through 50 MiB. The function creates the media row through the caller's RLS-scoped client, generates both UUID path segments server-side, and issues a one-time signed upload URL with upsert disabled.
- `complete_upload`: requires the same authenticated non-Client workspace membership. It downloads the uploaded object server-side, checks actual byte size and file signatures for JPEG, PNG, WebP, GIF, MP4, QuickTime, and PDF, and records a server-only validation result. Invalid objects are rejected and removed.\n- `create_download`: requires the same authenticated non-Client workspace membership and a `validated` server-only inspection record. It checks that the object key is rooted under the exact workspace and media UUIDs, then issues a 60-second signed download URL.

## Security boundaries

- The service-role key is used only inside the Edge Function for Storage signing and rollback of a metadata row if signing fails. It is never returned.
- Browser input cannot choose the storage key, bucket, media UUID, or signed URL expiry.
- The bucket remains private. The Storage object RLS migration and the server-only `media_asset_inspections` ledger are required before rollout. Direct authenticated downloads are blocked until the inspection ledger records a validated file.
- No authenticated delete action is exposed.
- The signed upload URL is a bearer capability; anyone possessing it can upload to that one object until expiry. Supabase's signed upload URLs are valid for up to two hours. Keep them out of logs and analytics.
- Declared MIME and size are preflight checks. `complete_upload` now checks magic-byte signatures and actual byte size, but this is not a full parser, decompression-bomb defense, image re-encoding, video transcoding, or malware scan. Do not pass user media to a publishing provider until a malware/content scanning service and safe media processing pipeline are integrated.
- Abandoned metadata rows/objects need a separate trusted cleanup process.

## Required next gates

1. Run the static security suite and Preview build on this commit.
2. Provision the private bucket only after the isolated Storage fixtures and live tests are ready.
3. Apply the Storage RLS migration to isolated staging, then execute all live Storage assertions.
4. Add malware scanning, full parser validation, safe re-encoding/transcoding, and abandoned-upload cleanup.
5. Implement a private scheduled publishing worker that reads media only after rechecking workspace, approval, connected account, and current lease. No worker is deployed and no provider post is sent by this change.
