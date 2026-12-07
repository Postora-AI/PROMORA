# PROMORA private media storage — staging setup and security gate

Status: preparation only. Read-only staging inspection found no Storage buckets. No bucket or policy has been created.

## Required storage design
- Create a private bucket named `workspace-media`; do not enable public access.
- Object key format: `<workspace_uuid>/<media_uuid>/<opaque_filename>`. Never accept a client-supplied arbitrary bucket/key as authorization.
- Store only the object key in `media_assets.storage_key`; do not store public URLs or long-lived signed URLs.
- Authorize upload/download through authenticated Edge Function or Storage policies that verify membership in the key's workspace. Client role must be restricted to assigned content/media if product rules require that.
- Enforce MIME allowlist, file-size limits, random object names, image/video validation, and malware/content scanning where supported.
- Delete objects on asset deletion through a trusted server workflow; handle orphan cleanup separately.
- Publishing worker must verify `media_assets.workspace_id = publishing_jobs.workspace_id` and mint short-lived signed URLs only when required by a provider.

## Do not do yet
Do not create a public bucket, enable anonymous reads, expose service_role, or put storage credentials in source/ChatGPT. Do not deploy a media upload endpoint until policies, file limits, and lifecycle tests are present.
