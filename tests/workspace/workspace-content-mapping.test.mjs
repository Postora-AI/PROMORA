import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceContentToPost, localScheduleToIso, toDatabasePlatform, toDatabaseContentType } from '../../src/lib/workspaceContentMapping.ts';

const row = {
  id: 'content-1', workspace_id: 'workspace-1', title: 'Launch post',
  caption: 'A launch caption', hashtags: '#launch', platform: 'facebook',
  content_type: 'reel', status: 'pending_approval',
  scheduled_at: '2026-12-09T12:30:00.000Z', publishing_mode: 'approval_required',
  media_asset_id: null, created_at: '2026-12-08T10:00:00.000Z',
  updated_at: '2026-12-08T10:00:00.000Z',
};

test('workspace content maps database fields and approval status into calendar posts', () => {
  const post = workspaceContentToPost(row);
  assert.equal(post.id, 'content-1');
  assert.equal(post.title, 'Launch post');
  assert.equal(post.platform, 'Facebook');
  assert.equal(post.type, 'Reel');
  assert.equal(post.status, 'pending-approval');
  assert.equal(post.mode, 'Approval required');
  assert.match(post.date, /^\\d{4}-\\d{2}-\\d{2}$/);
  assert.match(post.time, /^\\d{2}:\\d{2}$/);
});

test('workspace calendar schedule serializes a valid local date and time', () => {
  assert.match(localScheduleToIso('2026-12-09', '18:30'), /^2026-12-09T/);
  assert.throws(() => localScheduleToIso('not-a-date', '18:30'), /INVALID_SCHEDULE_DATE_TIME/);
  assert.throws(() => localScheduleToIso('2026-12-09', 'tomorrow'), /INVALID_SCHEDULE_DATE_TIME/);
});

test('calendar platform and content format map to database values', () => {
  assert.equal(toDatabasePlatform('Facebook'), 'facebook');
  assert.equal(toDatabasePlatform('Instagram'), 'instagram');
  assert.equal(toDatabasePlatform('Both'), 'both');
  assert.equal(toDatabaseContentType('Reel'), 'reel');
});
