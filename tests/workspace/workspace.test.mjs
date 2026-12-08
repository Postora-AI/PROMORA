import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_ROLES,
  getInitialActiveWorkspaceId,
  isWorkspaceContextCurrent,
  isWorkspaceRole,
  resolveSelectedWorkspaceId,
  resolveWorkspaceSummaries,
} from '../../src/lib/workspaceContext.ts';

const workspaceA = { id: 'workspace-a', name: 'Agency A', plan: 'free', role: 'workspace_owner' };
const workspaceB = { id: 'workspace-b', name: 'Agency B', plan: 'pro', role: 'workspace_client' };

test('workspace role vocabulary is separate from platform profile roles', () => {
  assert.deepEqual(WORKSPACE_ROLES, [
    'workspace_owner', 'workspace_admin', 'workspace_member', 'workspace_client',
  ]);
  for (const role of WORKSPACE_ROLES) assert.equal(isWorkspaceRole(role), true);
  for (const role of ['admin', 'super_admin', 'user', 'owner', null, undefined]) {
    assert.equal(isWorkspaceRole(role), false);
  }
});

test('membership role, not profile role or workspace owner_id, determines workspace authority', () => {
  const resolved = resolveWorkspaceSummaries(
    [{ workspace_id: 'workspace-a', role: 'workspace_admin' }],
    [{ id: 'workspace-a', name: 'Agency A', plan: 'free' }],
  );
  assert.equal(resolved[0].role, 'workspace_admin');
  assert.equal('profileRole' in resolved[0], false);
  assert.equal('owner_id' in resolved[0], false);
});

test('resolves only workspaces referenced by valid membership rows', () => {
  const resolved = resolveWorkspaceSummaries(
    [
      { workspace_id: 'workspace-a', role: 'workspace_owner' },
      { workspace_id: 'workspace-b', role: 'workspace_client' },
      { workspace_id: 'workspace-c', role: 'admin' },
      { workspace_id: 'workspace-missing', role: 'workspace_member' },
    ],
    [
      { id: 'workspace-a', name: 'Agency A', plan: 'free' },
      { id: 'workspace-b', name: 'Agency B', plan: 'pro' },
    ],
  );
  assert.deepEqual(resolved, [workspaceA, workspaceB]);
});

test('single membership selects the only workspace; multiple memberships require explicit choice', () => {
  assert.equal(getInitialActiveWorkspaceId([workspaceA]), 'workspace-a');
  assert.equal(getInitialActiveWorkspaceId([workspaceA, workspaceB]), null);
  assert.equal(getInitialActiveWorkspaceId([]), null);
});

test('workspace switching accepts only a currently authorized membership', () => {
  assert.equal(resolveSelectedWorkspaceId('workspace-b', [workspaceA, workspaceB]), 'workspace-b');
  assert.equal(resolveSelectedWorkspaceId('workspace-foreign', [workspaceA, workspaceB]), null);
  assert.equal(resolveSelectedWorkspaceId(null, [workspaceA]), 'workspace-a');
  assert.equal(resolveSelectedWorkspaceId(null, [workspaceA, workspaceB]), null);
});

test('empty memberships produce no implicit/demo workspace', () => {
  const resolved = resolveWorkspaceSummaries([], [
    { id: 'demo-workspace', name: 'Demo', plan: 'free' },
  ]);
  assert.deepEqual(resolved, []);
  assert.equal(getInitialActiveWorkspaceId(resolved), null);
});

test('previous account workspace context stays hidden until the current account resolves', () => {
  assert.equal(isWorkspaceContextCurrent('user-a', 'user-a'), true);
  assert.equal(isWorkspaceContextCurrent('user-a', 'user-b'), false);
  assert.equal(isWorkspaceContextCurrent(null, 'user-b'), false);
  assert.equal(isWorkspaceContextCurrent(null, null), true);
});
