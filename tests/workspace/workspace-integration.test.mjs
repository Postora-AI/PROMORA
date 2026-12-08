import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkspaceStorageKey, getWorkspaceStoreMountKey, resolveWorkspaceStorageNamespace, shouldUseDemoSeedData } from '../../src/lib/workspaceStorage.ts';
import { mapBrandProfileRow, toBrandProfilePayload } from '../../src/lib/brandProfileMapping.ts';

test('authenticated browser data is namespaced by both user and workspace', () => {
  const a = resolveWorkspaceStorageNamespace({ configured: true, demoEnabled: false, status: 'ready', userId: 'user-a', workspaceId: 'ws-a' });
  const b = resolveWorkspaceStorageNamespace({ configured: true, demoEnabled: false, status: 'ready', userId: 'user-a', workspaceId: 'ws-b' });
  const c = resolveWorkspaceStorageNamespace({ configured: true, demoEnabled: false, status: 'ready', userId: 'user-b', workspaceId: 'ws-a' });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.equal(getWorkspaceStorageKey('posts', a), 'promora:user:user-a:workspace:ws-a:posts');
});

test('client memberships never load local workspace preview records', () => {
  const namespace = resolveWorkspaceStorageNamespace({ configured: true, demoEnabled: false, status: 'ready', userId: 'client-user', workspaceId: 'workspace-a', role: 'workspace_client' });
  assert.equal(namespace, null);
});

test('no verified active workspace means no workspace storage access', () => {
  const namespace = resolveWorkspaceStorageNamespace({ configured: true, demoEnabled: true, status: 'loading', userId: 'user-a', workspaceId: null });
  assert.equal(namespace, null);
  assert.equal(getWorkspaceStorageKey('posts', namespace), null);
});

test('demo seed data is only allowed in explicit unconfigured demo mode', () => {
  assert.equal(shouldUseDemoSeedData(false, true), true);
  assert.equal(shouldUseDemoSeedData(false, false), false);
  assert.equal(shouldUseDemoSeedData(true, true), false);
});

test('brand profile database fields map to the workspace form model', () => {
  const mapped = mapBrandProfileRow({
    business_name: 'Studio A', website: null, industry: 'Retail', description: null,
    target_audience: 'Adults', location: null, preferred_language: 'Bengali', brand_tone: 'Bold',
    brand_colors: '#111', products_services: 'Goods', marketing_objectives: null, content_preferences: 'Weekly',
  }, { name: '', website: '', industry: '', description: '', audience: '', location: '', language: '', tone: '', colors: '', products: '', objectives: '', preferences: '' });
  assert.equal(mapped.name, 'Studio A');
  assert.equal(mapped.language, 'Bengali');
  assert.equal(mapped.website, '');
  assert.equal(mapped.preferences, 'Weekly');
});

test('brand profile writes always carry the selected workspace id', () => {
  const payload = toBrandProfilePayload('workspace-a', { name: 'A', website: '', industry: '', description: '', audience: '', location: '', language: '', tone: '', colors: '', products: '', objectives: '', preferences: '' });
  assert.equal(payload.workspace_id, 'workspace-a');
  assert.equal(payload.business_name, 'A');
});

test('locked client store remounts when active workspace or role changes', () => {
  const first = getWorkspaceStoreMountKey(null, 'client-user', 'ready', 'workspace-a', 'workspace_client');
  const second = getWorkspaceStoreMountKey(null, 'client-user', 'ready', 'workspace-b', 'workspace_client');
  const changedRole = getWorkspaceStoreMountKey(null, 'client-user', 'ready', 'workspace-a', 'workspace_member');
  assert.notEqual(first, second);
  assert.notEqual(first, changedRole);
});
