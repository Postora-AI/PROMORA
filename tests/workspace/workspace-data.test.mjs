import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageBrandProfile, canReadBrandProfile, canReadOperationalWorkspaceData, requireWorkspaceScope } from '../../src/lib/workspaceDataPolicy.ts';

test('clients cannot request brand profile or operational workspace data', () => {
  assert.equal(canReadBrandProfile('workspace_client'), false);
  assert.equal(canReadOperationalWorkspaceData('workspace_client'), false);
});

test('owner, admin and member can request role-appropriate workspace data', () => {
  for (const role of ['workspace_owner', 'workspace_admin', 'workspace_member']) {
    assert.equal(canReadBrandProfile(role), true);
    assert.equal(canReadOperationalWorkspaceData(role), true);
  }
});

test('workspace scope must be a non-empty ID', () => {
  assert.equal(requireWorkspaceScope('workspace-a'), 'workspace-a');
  assert.throws(() => requireWorkspaceScope(''), /WORKSPACE_SCOPE_REQUIRED/);
  assert.throws(() => requireWorkspaceScope(null), /WORKSPACE_SCOPE_REQUIRED/);
});

test('only workspace owners and admins can manage brand profiles', () => {
  assert.equal(canManageBrandProfile('workspace_owner'), true);
  assert.equal(canManageBrandProfile('workspace_admin'), true);
  assert.equal(canManageBrandProfile('workspace_member'), false);
  assert.equal(canManageBrandProfile('workspace_client'), false);
});
