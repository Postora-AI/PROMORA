import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metaScopesForPlatform, validateMetaStartPayload } from '../../supabase/functions/meta-oauth/meta-security.mjs';

test('Facebook OAuth requests publishing and Page Insights permissions', () => {
  const scopes = metaScopesForPlatform('facebook');
  assert.ok(scopes.includes('pages_show_list'));
  assert.ok(scopes.includes('pages_read_engagement'));
  assert.ok(scopes.includes('pages_manage_posts'));
  assert.ok(scopes.includes('read_insights'));
});

test('Instagram OAuth requests publishing and Instagram Insights permissions', () => {
  const scopes = metaScopesForPlatform('instagram');
  assert.ok(scopes.includes('pages_show_list'));
  assert.ok(scopes.includes('pages_read_engagement'));
  assert.ok(scopes.includes('instagram_basic'));
  assert.ok(scopes.includes('instagram_content_publish'));
  assert.ok(scopes.includes('instagram_manage_insights'));
});

test('unsupported Meta platform cannot receive an OAuth permission set', () => {
  assert.throws(() => metaScopesForPlatform('tiktok'), /unsupported_meta_platform/);
});

test('Meta OAuth start payload remains workspace- and platform-bound', () => {
  const valid = validateMetaStartPayload({
    action: 'start',
    workspace_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    platform: 'instagram',
  });
  assert.equal(valid.ok, true);
  assert.equal(validateMetaStartPayload({
    action: 'start',
    workspace_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    platform: 'tiktok',
  }).ok, false);
});
