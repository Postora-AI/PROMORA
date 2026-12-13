import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectMediaContentType, isMediaContentTypeAllowed } from '../../supabase/functions/media-storage/media-validation.mjs';
import { ensurePrivateWorkspaceMediaBucket } from '../../supabase/functions/_shared/workspace-media-bucket.mjs';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261207230000_private_workspace_media_storage.sql', import.meta.url),
  'utf8',
);
const validationMigration = readFileSync(
  new URL('../../supabase/migrations/20261208000000_media_content_validation.sql', import.meta.url),
  'utf8',
);
const bucketScript = readFileSync(
  new URL('../../scripts/create-private-media-bucket.mjs', import.meta.url),
  'utf8',
);
const integration = readFileSync(
  new URL('../integration/supabase-storage-rls.mjs', import.meta.url),
  'utf8',
);

test('AI image and video endpoints verify the private bucket before claiming or debiting a request', () => {
  for (const source of [imageGenerationFunction, videoGenerationFunction]) {
    assert.match(source, /ensurePrivateWorkspaceMediaBucket\(admin\.storage\)/);
    assert.ok(source.indexOf('ensurePrivateWorkspaceMediaBucket') < source.indexOf('consume_workspace_ai_credits'));
  }
});

test('bucket helper creates only on not-found and verifies exact private settings', async () => {
  let bucket = null;
  let createCalls = 0;
  const storage = {
    getBucket: async () => bucket
      ? { data: bucket, error: null }
      : { data: null, error: { status: 404 } },
    createBucket: async (name, options) => {
      createCalls += 1;
      bucket = {
        name,
        public: options.public,
        file_size_limit: options.fileSizeLimit,
        allowed_mime_types: [...options.allowedMimeTypes],
      };
      return { data: bucket, error: null };
    },
  };
  assert.equal(await ensurePrivateWorkspaceMediaBucket(storage), true);
  assert.equal(createCalls, 1);
  assert.equal(bucket.public, false);
  assert.equal(bucket.file_size_limit, 52_428_800);
});

test('bucket helper refuses to overwrite a pre-existing public or misconfigured bucket', async () => {
  let createCalls = 0;
  const storage = {
    getBucket: async () => ({ data: { public: true, file_size_limit: 52_428_800, allowed_mime_types: [] }, error: null }),
    createBucket: async () => { createCalls += 1; return { error: null }; },
  };
  assert.equal(await ensurePrivateWorkspaceMediaBucket(storage), false);
  assert.equal(createCalls, 0);
});

test('private bucket is provisioned only through the Storage API with bounded restrictions', () => {
  assert.match(bucketScript, /storage\.createBucket\(bucketName, bucketOptions\)/);
  assert.match(bucketScript, /public: false/);
  assert.match(bucketScript, /fileSizeLimit: 52_428_800/);
  assert.match(bucketScript, /allowedMimeTypes/);
  assert.match(migration, /direct SQL writes to storage\.buckets\/storage\.objects are not supported/);
  assert.doesNotMatch(migration, /insert into storage\.buckets/i);
});

test('object keys require workspace UUID, media UUID, and opaque filename', () => {
  assert.equal((migration.match(/cardinality\(storage\.foldername\(name\)\) = 2/g) ?? []).length, 4);
  assert.equal((migration.match(/storage\.filename\(name\) ~/g) ?? []).length, 4);
});

test('read, insert, and update policies enforce workspace membership and deny clients', () => {
  for (const policy of ['workspace_media_select', 'workspace_media_insert', 'workspace_media_update']) {
    assert.ok(migration.includes(policy));
  }
  assert.equal((migration.match(/private\.is_workspace_member\(/g) ?? []).length, 4);
  assert.equal((migration.match(/not private\.is_workspace_client\(/g) ?? []).length, 4);
  assert.match(migration, /to authenticated/);
});

test('authenticated users receive no object delete policy', () => {
  assert.doesNotMatch(migration, /create policy[^;]+for delete/is);
});

test('upsert has both select and update policy coverage', () => {
  assert.match(migration, /create policy workspace_media_select[\s\S]+create policy workspace_media_update/);
  assert.match(migration, /for update[\s\S]+with check/i);
});

test('live Storage tests require explicit opt-in and reject Production', () => {
  assert.match(integration, /PROMORA_STORAGE_INTEGRATION_TESTS !== 'true'/);
  assert.match(integration, /nppeoxaamraysxxrgiak/);
  assert.match(integration, /projectRef === process\.env\.SUPABASE_STORAGE_PRODUCTION_PROJECT_REF/);
  assert.match(integration, /finally/);
  assert.match(integration, /service\.storage\.from\(bucket\)\.remove/);
});

test('live Storage tests cover four roles and cross-tenant access', () => {
  for (const role of ['workspace_owner', 'workspace_admin', 'workspace_member', 'workspace_client']) {
    assert.ok(integration.includes(role));
  }
  for (const marker of [
    'another workspace owner cannot download',
    'workspace Client cannot upload',
    'malformed workspace path is rejected',
    'short-lived signed URL',
  ]) assert.ok(integration.includes(marker));
});

const supabaseConfig = readFileSync(
  new URL('../../supabase/config.toml', import.meta.url),
  'utf8',
);

const mediaValidator = readFileSync(
  new URL('../../supabase/functions/media-storage/media-validation.mjs', import.meta.url),
  'utf8',
);
const mediaFunction = readFileSync(
  new URL('../../supabase/functions/media-storage/index.ts', import.meta.url),
  'utf8',
);
const imageGenerationFunction = readFileSync(
  new URL('../../supabase/functions/ai-image-generate/index.ts', import.meta.url),
  'utf8',
);
const videoGenerationFunction = readFileSync(
  new URL('../../supabase/functions/ai-video-generate/index.ts', import.meta.url),
  'utf8',
);
const imageUploadClient = readFileSync(
  new URL('../../src/lib/aiImageMedia.ts', import.meta.url),
  'utf8',
);

test('media upload client uses a signed upload and waits for server-side validation', () => {
  assert.match(imageUploadClient, /action: 'create_upload'/);
  assert.match(imageUploadClient, /uploadToSignedUrl/);
  assert.match(imageUploadClient, /action: 'complete_upload'/);
  assert.match(imageUploadClient, /validation_status !== 'validated'/);
});

test('media service permits the exact PROMORA Worker Preview origin without wildcard CORS', () => {
  assert.match(mediaFunction, /promora-preview\.jawadazimkhan\.workers\.dev/);
  assert.match(mediaFunction, /parsed\.origin === origin/);
  assert.match(mediaFunction, /isAllowedOrigin\(origin\)/);
  assert.doesNotMatch(mediaFunction, /Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*["']/);
});

test('media Edge Function verifies caller identity and denies Client role', () => {
  assert.match(mediaFunction, /auth\.getUser\(match\[1\]\)/);
  for (const role of ['workspace_owner', 'workspace_admin', 'workspace_member']) {
    assert.ok(mediaFunction.includes(role));
  }
  assert.doesNotMatch(mediaFunction, /workspace_client.*createSigned/);
  assert.match(mediaFunction, /media_permission_denied/);
  assert.match(supabaseConfig, /\[functions\.media-storage\][\s\S]*?verify_jwt\s*=\s*true/);
});

test('media upload URL is scoped to a server-generated tenant/media key', () => {
  assert.match(mediaFunction, /crypto\.randomUUID\(\)/);
  assert.match(mediaFunction, /\$\{workspaceId\}\/\$\{mediaId\}\/upload-/);
  assert.match(mediaFunction, /createSignedUploadUrl\(storageKey, \{ upsert: false \}\)/);
  assert.match(mediaFunction, /MAX_FILE_BYTES = 52_428_800/);
  assert.match(mediaFunction, /MIME_BY_KIND/);
  assert.match(mediaFunction, /createSignedUrl\(media\.storage_key, 60\)/);
});

test('media download lookup is user-RLS scoped and rejects mismatched tenant paths', () => {
  assert.match(mediaFunction, /from\("media_assets"\)[\s\S]*?eq\("workspace_id", workspaceId\)/);
  assert.match(mediaFunction, /startsWith\(expectedPrefix\)/);
  assert.match(mediaFunction, /Cache-Control.*no-store/);
  assert.doesNotMatch(mediaFunction, /console\.(log|error).*serviceKey/i);
});

test('media content validation is server-only and gates direct Storage downloads', () => {
  assert.match(validationMigration, /create table if not exists public\.media_asset_inspections/);
  assert.match(validationMigration, /revoke all on public\.media_asset_inspections from anon, authenticated/);
  assert.match(validationMigration, /grant all on public\.media_asset_inspections to service_role/);
  assert.match(validationMigration, /validation_status = 'validated'/);
  assert.match(validationMigration, /private\.is_media_content_validated/);
  assert.match(mediaFunction, /action === "complete_upload"/);
  assert.match(mediaFunction, /uploaded_media_content_invalid/);
  assert.match(mediaFunction, /createSignedUrl\(media\.storage_key, 60\)/);
  assert.match(mediaFunction, /inspection\.validation_status !== "validated"/);
  for (const signature of ['PNG', 'GIF87a', 'RIFF', 'ftyp', '%PDF-']) assert.ok(mediaValidator.includes(signature));
});

test('media signature validator recognizes supported formats and rejects spoofed types', () => {
  const fixtures = [
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png', 'image'],
    [new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg', 'image'],
    [new TextEncoder().encode('GIF89a'), 'image/gif', 'image'],
    [new TextEncoder().encode('RIFFxxxxWEBP'), 'image/webp', 'image'],
    [new TextEncoder().encode('xxxxftypisom'), 'video/mp4', 'video'],
    [new TextEncoder().encode('xxxxftypqt  '), 'video/quicktime', 'video'],
    [new TextEncoder().encode('%PDF-1.7'), 'application/pdf', 'brief'],
  ];
  for (const [bytes, expected, kind] of fixtures) {
    const detected = detectMediaContentType(bytes);
    assert.equal(detected, expected);
    assert.equal(isMediaContentTypeAllowed(kind, detected, expected), true);
  }
  const spoofed = detectMediaContentType(new TextEncoder().encode('<html>not a PDF</html>'));
  assert.equal(spoofed, null);
  assert.equal(isMediaContentTypeAllowed('brief', spoofed, 'application/pdf'), false);
  assert.equal(isMediaContentTypeAllowed('image', 'application/pdf', 'application/pdf'), false);
  assert.equal(detectMediaContentType(new Uint8Array([0x89, 0x50, 0x4e])), null);
});

test('media validation migration is complete SQL and has no truncated policy fragments', () => {
  assert.equal((validationMigration.match(/^begin;$/gmi) ?? []).length, 1);
  assert.equal((validationMigration.match(/^commit;$/gmi) ?? []).length, 1);
  assert.match(validationMigration, /create policy workspace_media_select[\s\S]+?private\.is_media_content_validated\([\s\S]+?\)\s*\);\s*commit;\s*$/i);
  assert.doesNotMatch(validationMigration, /commit;\s+and\s+(?:storage\.|private\.)/i);
  assert.doesNotMatch(validationMigration, /\(\(storage\.foldername\(name\)\)\[2\] ~\*/);
});
