import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261207230000_private_workspace_media_storage.sql', import.meta.url),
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
