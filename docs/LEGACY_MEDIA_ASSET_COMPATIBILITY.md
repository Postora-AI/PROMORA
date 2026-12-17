# Legacy Media Asset Compatibility and Storage API Test Gate

**Status: source audit complete; real Storage API verification remains blocked.** This document is a test/review guide, not approval to change Hosted Staging or Production.

## Confirmed storage format change

The previous application upload path wrote objects directly to the private `media` bucket using keys shaped like:

- `<workspace UUID>/images/<timestamp>-<filename>`
- `<workspace UUID>/clips/<timestamp>-<filename>`
- `<workspace UUID>/exports/<filename>`
- `<workspace UUID>/music/<filename>`

The current `media-storage` flow uses the private `workspace-media` bucket and creates a media row plus a pending inspection before issuing a signed upload URL. Its key shape is:

- `<workspace UUID>/<media UUID>/<generated object name>`

The current Edge Function accepts only an exact workspace/media pair and one safe object-name segment. It creates the signed upload URL server-side with `upsert: false` (the URL is time-limited, not inherently single-use), validates file size and content signatures before marking an inspection validated, and issues downloads only for validated inspections.

The read-only Hosted Staging inventory recorded in `AI_STAGING_COMPATIBILITY_ADAPTER.md` found `workspace-media` but no legacy `media` bucket. No hosted bucket or object was created, changed, or deleted for this audit.

## Image Studio compatibility finding

The prior Image Studio and Video Studio loaders used `signedMediaUrl` against the `media` bucket. The current `signedMediaUrl` delegates to the new `media-storage` endpoint, which interprets the first two key segments as workspace UUID and media UUID. A legacy key whose second segment is `images`, `clips`, `exports`, or `music` cannot satisfy that contract.

Before the UI correction, an inaccessible legacy Image Studio row could be displayed like a text brief because its signed URL was null. The current UI now distinguishes recognized legacy keys as **Legacy · re-upload**, and reports unavailable media rather than pretending the asset is a brief. It does not bypass the new inspection gate or mutate the original asset row.

### Recovery boundary

- Existing legacy objects can be recovered only if their original private `media` bucket and object still exist and their access policy can be verified.
- The inspected Hosted Staging project has no `media` bucket, so no recovery path can be claimed for objects that existed only there.
- Do not create a replacement legacy bucket or issue direct Storage URLs as a workaround.
- To bring an original file into the current library, the user must re-upload it through `media-storage`; this creates a new media ID/key and a fresh inspection record.
- Replacing a validated object must create a new media asset/key. Never overwrite the validated object in place.

## Disposable Storage API test matrix

Run only against a local Supabase stack or a sanitized disposable clone. The target must be positively identified as disposable before any fixture writes. Do not point this test at Hosted Staging or Production.

1. **Provisioning:** verify an existing private `workspace-media` bucket is read without mutation; verify missing-bucket creation only in the disposable target; reject public, wrong-size, or wrong-MIME bucket configuration.
2. **Upload creation:** authenticated owner/member can create an upload for their workspace; client, outsider, malformed workspace, unsupported kind/MIME, zero/oversized file, and oversized request body are rejected.
3. **Signed upload:** upload a valid PNG, JPEG, WebP, GIF, MP4, QuickTime, and PDF fixture through the returned signed URL/token. Verify each file's actual bytes, not only its declared MIME.
4. **Completion:** valid signature + exact expected size becomes validated; MIME spoofing, truncated content, size mismatch, and unsupported signatures are rejected and the uploaded object is cleaned up.
5. **Replay / overwrite:** after the first upload completes, replay the same signed upload token against its now-existing object key and verify that `upsert: false` prevents replacement. Do not assume the token is single-use or revoked; the signed upload URL is time-limited (two hours). A replacement must use a different media ID and object key.
6. **Download:** pending/rejected/missing inspections and cross-workspace media IDs cannot receive signed URLs; validated media can be downloaded only by an authorized workspace role.
7. **RLS/policy behavior:** verify authenticated INSERT for valid new keys, validated-only SELECT, and that authenticated UPDATE of an existing validated object is denied after the candidate UPDATE-policy remediation. Verify DELETE/cleanup behavior separately.
8. **Legacy behavior:** seed legacy-shaped rows and verify the UI identifies them as legacy/unavailable, never as validated current assets. If a private legacy bucket is present in a separate disposable environment, test its existing read policy independently before considering any read-only compatibility fallback.

## Evidence boundary

The current CI/PGlite tests cover pure signature detection, MIME-kind matching, key validation, selected RLS predicates, and the policy-level UPDATE finding. They do **not** exercise the Supabase Storage HTTP API, signed upload token behavior, actual object replacement, signed download URLs, or cleanup semantics.

Do not remove `workspace_media_update`, create a Staging migration, or claim the Storage API gate passed until the complete matrix above succeeds against a disposable target and the resulting evidence is reviewed.


## Opt-in real Storage API smoke test

The repository now includes `npm run test:storage-api` (`tests/storage/storage-api.integration.test.mjs`). The audit/build workflow runs it on every CI pass. With no explicit disposable-target approvals and credentials, it reports a skip and performs no network request or write.

For an isolated local Supabase stack or sanitized disposable project only, provide all of the following environment values:

- `PROMORA_STORAGE_TEST_DISPOSABLE=true`
- `PROMORA_STORAGE_TEST_ALLOW_WRITES=true`
- `PROMORA_STORAGE_TEST_PROJECT_REF=local` for local Supabase, or the exact 20-character project ref of the disposable hosted clone
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `PROMORA_STORAGE_TEST_ACCESS_TOKEN` for an authenticated owner/admin/member in the disposable project
- `PROMORA_STORAGE_TEST_WORKSPACE_ID` for a workspace belonging to that test user
- Optional `PROMORA_STORAGE_TEST_NONMEMBER_ACCESS_TOKEN` for a second authenticated user who is **not** a member of that same workspace; when supplied, the smoke test verifies that user cannot create uploads or request downloads for it
- Optional `PROMORA_STORAGE_TEST_CLIENT_ACCESS_TOKEN` for a user whose role is `workspace_client` in the test workspace; when supplied, the smoke test verifies the review-only client cannot create uploads or request downloads

For hosted targets, the URL hostname must exactly match `<PROMORA_STORAGE_TEST_PROJECT_REF>.supabase.co`; local mode accepts only `localhost` or `127.0.0.1` with project ref `local`. The script refuses to run unless both explicit approvals are set and all values are present. Never supply Hosted Staging or Production credentials.

The current smoke test exercises a real PNG signed upload, completion/signature validation, signed-token replay rejection, authenticated direct Storage upsert/UPDATE denial for an existing validated object, validated signed download and byte-for-byte download verification, plus rejection of a non-image payload declared as PNG. It cleans up created test objects and rows using the disposable project's service-role key. When the optional non-member token is supplied, it also checks that a second authenticated user cannot create uploads or request downloads in the first user’s workspace. When the optional client token is supplied, it verifies that a `workspace_client` member is denied both upload and download actions. The current Edge Function exposes no user-facing delete action; fixture cleanup is performed with the disposable project’s service-role client and must not be confused with app-facing deletion behavior. It does not yet replace the full multi-format, cross-workspace, role-matrix, bucket-provisioning and UPDATE-policy matrix above. A skipped CI smoke test is not a passed real Storage API test.
