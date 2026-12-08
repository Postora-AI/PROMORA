import test from 'node:test';
import assert from 'node:assert/strict';
import { canDeleteWorkspaceContent, canEditScheduledWorkspaceContent, canEditWorkspaceDraft, canManageBrandProfile, canManageWorkspaceContent, canUseVideoStudio, canUseImageStudio, canReadBrandProfile, canReadOperationalWorkspaceData, canManageSocialAccounts, canManageWorkspaceSettings, requireWorkspaceScope } from '../../src/lib/workspaceDataPolicy.ts';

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

test('workspace members can create and update content but Clients cannot', () => {
  for (const role of ['workspace_owner', 'workspace_admin', 'workspace_member']) {
    assert.equal(canManageWorkspaceContent(role), true);
  }
  assert.equal(canManageWorkspaceContent('workspace_client'), false);
});

test('only workspace owners and admins can delete workspace content', () => {
  assert.equal(canDeleteWorkspaceContent('workspace_owner'), true);
  assert.equal(canDeleteWorkspaceContent('workspace_admin'), true);
  assert.equal(canDeleteWorkspaceContent('workspace_member'), false);
  assert.equal(canDeleteWorkspaceContent('workspace_client'), false);
});

test('workspace draft editing is allowed for Owner/Admin/Member but denied to Clients', () => {
  assert.equal(canEditWorkspaceDraft('workspace_owner'), true);
  assert.equal(canEditWorkspaceDraft('workspace_admin'), true);
  assert.equal(canEditWorkspaceDraft('workspace_member'), true);
  assert.equal(canEditWorkspaceDraft('workspace_client'), false);
});

test('Calendar editing is limited to scheduled, pending-approval and failed items', () => {
  for (const status of ['scheduled', 'pending_approval', 'failed']) {
    assert.equal(canEditScheduledWorkspaceContent(status), true);
  }
  for (const status of ['draft', 'publishing', 'published', 'archived', 'unknown']) {
    assert.equal(canEditScheduledWorkspaceContent(status), false);
  }
});


test('Video Studio is available to workspace Owner/Admin/Member but blocked for Clients', () => {
  assert.equal(canUseVideoStudio('workspace_owner'), true);
  assert.equal(canUseVideoStudio('workspace_admin'), true);
  assert.equal(canUseVideoStudio('workspace_member'), true);
  assert.equal(canUseVideoStudio('workspace_client'), false);
});


test('Image Studio is available to workspace Owner/Admin/Member but blocked for Clients', () => {
  assert.equal(canUseImageStudio('workspace_owner'), true);
  assert.equal(canUseImageStudio('workspace_admin'), true);
  assert.equal(canUseImageStudio('workspace_member'), true);
  assert.equal(canUseImageStudio('workspace_client'), false);
});

test('social account management is restricted to workspace Owners and Admins', () => {
  assert.equal(canManageSocialAccounts('workspace_owner'), true);
  assert.equal(canManageSocialAccounts('workspace_admin'), true);
  assert.equal(canManageSocialAccounts('workspace_member'), false);
  assert.equal(canManageSocialAccounts('workspace_client'), false);
});

test('workspace rename permission is restricted to the actual workspace Owner role', () => {
  assert.equal(canManageWorkspaceSettings('workspace_owner'), true);
  assert.equal(canManageWorkspaceSettings('workspace_admin'), false);
  assert.equal(canManageWorkspaceSettings('workspace_member'), false);
  assert.equal(canManageWorkspaceSettings('workspace_client'), false);
});
