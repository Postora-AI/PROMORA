import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAgentTasks, normalizeBrand, normalizeNotifications } from '../../src/lib/storeNormalization.ts';

test('normalizeBrand fills missing legacy fields without discarding valid saved values', () => {
  const fallback = { name: 'Demo Bistro', tone: 'Luxury & warm', industry: 'Hospitality', products: 'Menu' };
  assert.deepEqual(normalizeBrand({ name: 'My Cafe', tone: null, industry: 'Cafe' }, fallback), {
    name: 'My Cafe', tone: 'Luxury & warm', industry: 'Cafe', products: 'Menu',
  });
  assert.deepEqual(normalizeBrand(null, fallback), fallback);
});

test('normalizeAgentTasks recovers incomplete saved demo tasks safely', () => {
  const fallback = [{ id: 'seed', instruction: 'Seed task', start: '2026-12-12', end: '2026-12-20', dailyPosts: 1, dailyVideos: 1, platforms: 'Both', mode: 'Automatic', status: 'Planning', progress: 0, createdAt: '2026-12-11', creditsUsed: 0 }];
  const rows = normalizeAgentTasks([{ id: 'old-task', instruction: 'Older campaign', dailyPosts: 2, creditsUsed: NaN }, null, 'bad-row'], fallback);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'old-task');
  assert.equal(rows[0].instruction, 'Older campaign');
  assert.equal(rows[0].dailyPosts, 2);
  assert.equal(rows[0].dailyVideos, 0);
  assert.equal(rows[0].status, 'Needs attention');
  assert.equal(rows[0].creditsUsed, 0);
  assert.equal(rows[0].start, '2026-12-12');
  assert.deepEqual(normalizeAgentTasks({ stale: true }, fallback), fallback);
});

test('normalizeNotifications repairs incomplete notifications and rejects malformed containers', () => {
  const fallback = [{ id: 'n1', title: 'Seed', body: '', kind: 'info', read: false, time: 'Now' }];
  assert.deepEqual(normalizeNotifications([{ title: 'Saved alert' }, null], fallback), [{
    title: 'Saved alert', id: 'recovered-notification-1', body: '', kind: 'info', read: false, time: 'Recently',
  }]);
  assert.deepEqual(normalizeNotifications('broken', fallback), fallback);
});
