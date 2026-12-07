import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  new URL('../../supabase/migrations/20261207230000_private_workspace_media_storage.sql', import.meta.url),
  'utf8',
);

test('workspace media bucket is private and has bounded upload constraints', () => {
  assert.match(migration, /'workspace-media'\s*,\s*'workspace-media'\s*,\s*false/s);
  assert.match(migration, /52428800/);
  assert.match(migration, /allowed_mime_types/);
});

test('object keys require workspace UUID, media UUID, and opaque filename', () => {
  assert.equal((migration.match(/cardinality\(storage\.foldername\(name\)\) = 2/g) ?? []).length, 6);
  assert.equal((migration.match(/storage\.filename\(name\) ~/g) ?? []).length, 6);
});

test('read, insert, and update policies enforce workspace membership and deny clients', () => {
  for (const policy of ['workspace_media_select', 'workspace_media_insert', 'workspace_media_update']) {
    assert.ok(migration.includes(policy));
  }
  assert.equal((migration.match(/private\.is_workspace_member\(/g) ?? []).length, 6);
  assert.equal((migration.match(/not private\.is_workspace_client\(/g) ?? []).length, 6);
  assert.match(migration, /to authenticated/);
});

test('authenticated users receive no object delete policy', () => {
  assert.doesNotMatch(migration, /create policy[^;]+for delete/is);
});

test('upsert has both select and update policy coverage', () => {
  assert.match(migration, /create policy workspace_media_select[\s\S]+create policy workspace_media_update/);
  assert.match(migration, /for update[\s\S]+with check/i);
});
