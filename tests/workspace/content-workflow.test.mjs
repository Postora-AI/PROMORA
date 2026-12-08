import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageClientAssignments, canSubmitContentReview, requireWorkspaceScope } from '../../src/lib/workspaceDataPolicy.ts';

test('only workspace Owners/Admins can manage client assignments', () => {
  assert.equal(canManageClientAssignments('workspace_owner'), true);
  assert.equal(canManageClientAssignments('workspace_admin'), true);
  assert.equal(canManageClientAssignments('workspace_member'), false);
  assert.equal(canManageClientAssignments('workspace_client'), false);
});

test('only Client members can submit content review decisions', () => {
  assert.equal(canSubmitContentReview('workspace_client'), true);
  assert.equal(canSubmitContentReview('workspace_owner'), false);
  assert.equal(canSubmitContentReview('workspace_admin'), false);
  assert.equal(canSubmitContentReview('workspace_member'), false);
});

test('workflow actions require an explicit workspace scope', () => {
  assert.equal(requireWorkspaceScope('workspace-a'), 'workspace-a');
  assert.throws(() => requireWorkspaceScope('  '), /WORKSPACE_SCOPE_REQUIRED/);
});
