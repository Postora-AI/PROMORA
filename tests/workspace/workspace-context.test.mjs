import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {
  getInitialActiveWorkspaceId,
  isWorkspaceContextCurrent,
  resolveSelectedWorkspaceId,
  resolveWorkspaceSummaries,
} from '../../src/lib/workspaceContext.mjs';

const workspace = (id, role = 'workspace_member') => ({
  id, name: `Workspace ${id}`, plan: 'free', role,
});

test('workspace context resolves only recognized membership roles', () => {
  const result = resolveWorkspaceSummaries(
    [
      { workspace_id: 'a', role: 'workspace_owner' },
      { workspace_id: 'b', role: 'platform_admin' },
      { workspace_id: 'c', role: 'workspace_client' },
    ],
    ['a', 'b', 'c'].map((id) => ({ id, name: `Workspace ${id}`, plan: 'free' })),
  );
  assert.deepEqual(result.map((item) => [item.id, item.role]), [
    ['a', 'workspace_owner'], ['c', 'workspace_client'],
  ]);
});

test('missing workspace metadata and duplicate membership rows fail closed/deduplicate', () => {
  const result = resolveWorkspaceSummaries(
    [
      { workspace_id: 'a', role: 'workspace_member' },
      { workspace_id: 'a', role: 'workspace_admin' },
      { workspace_id: 'missing', role: 'workspace_owner' },
    ],
    [{ id: 'a', name: 'A' }],
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].plan, 'free');
});

test('multiple workspaces require explicit selection and stale selections are rejected', () => {
  const list = [workspace('a'), workspace('b')];
  assert.equal(getInitialActiveWorkspaceId(list), null);
  assert.equal(resolveSelectedWorkspaceId('b', list), 'b');
  assert.equal(resolveSelectedWorkspaceId('removed', list), null);
  assert.equal(getInitialActiveWorkspaceId([workspace('only')]), 'only');
});

test('previous account workspace data is hidden until current user lookup resolves', () => {
  assert.equal(isWorkspaceContextCurrent('user-a', 'user-b'), false);
  assert.equal(isWorkspaceContextCurrent('user-b', 'user-b'), true);
});


test('provider derives access from membership rows and fails closed on incomplete context', async () => {
  const source = await readFile(new URL('../../src/lib/WorkspaceProvider.tsx', import.meta.url), 'utf8');
  assert.match(source, /from\('workspace_members'\)/);
  assert.match(source, /\.eq\('user_id', userId\)/);
  assert.match(source, /WORKSPACE_CONTEXT_INCOMPLETE/);
  assert.doesNotMatch(source, /profiles\.role|owner_id/);
});

test('application mounts workspace provider inside authenticated context', async () => {
  const source = await readFile(new URL('../../src/main.tsx', import.meta.url), 'utf8');
  assert.match(source, /<AuthProvider>[\\s\\S]*<WorkspaceProvider>[\\s\\S]*<StoreProvider>/);
});
