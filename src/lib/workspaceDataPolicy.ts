import type { WorkspaceRole } from './workspaceContext';

/** Browser reads are additionally constrained by RLS; these checks avoid
 * requesting tables that the current workspace role is not allowed to read. */
export function canReadBrandProfile(role: WorkspaceRole): boolean {
  return role !== 'workspace_client';
}

export function canReadOperationalWorkspaceData(role: WorkspaceRole): boolean {
  return role !== 'workspace_client';
}

export function requireWorkspaceScope(workspaceId: string | null | undefined): string {
  if (typeof workspaceId !== 'string' || workspaceId.trim().length === 0) {
    throw new Error('WORKSPACE_SCOPE_REQUIRED');
  }
  return workspaceId;
}

/** The Staging brand_profiles write policies allow workspace owners/admins only. */
export function canManageBrandProfile(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin';
}


/** Social account connections and settings are restricted to workspace Owners/Admins. */
export function canManageSocialAccounts(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin';
}

/** The live workspaces table currently allows workspace Owners to rename a workspace. */
export function canManageWorkspaceSettings(role: WorkspaceRole): boolean {
  return role === 'workspace_owner';
}

/** Only workspace Owners/Admins can assign or unassign Client content. */
export function canManageClientAssignments(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin';
}

/** Only Client members can submit approval decisions on assigned content. */
export function canSubmitContentReview(role: WorkspaceRole): boolean {
  return role === 'workspace_client';
}

/** Workspace members may create and update content; Clients are read-only. */
export function canManageWorkspaceContent(role: WorkspaceRole): boolean {
  return role !== 'workspace_client';
}

/** Draft editing follows the same workspace content update policy; Clients are read-only. */
export function canEditWorkspaceDraft(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin' || role === 'workspace_member';
}

/** Only scheduled, awaiting-approval, or failed items can be edited in Calendar. */
export function canEditScheduledWorkspaceContent(status: string): boolean {
  return status === 'scheduled' || status === 'pending_approval' || status === 'failed';
}

/** Staging content_items DELETE policy is restricted to workspace Owner/Admin. */
export function canDeleteWorkspaceContent(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin';
}


/** Video Studio stores project settings locally; Client review roles must not open that editor. */
export function canUseVideoStudio(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin' || role === 'workspace_member';
}


/** Image Studio creates and edits media; Clients are limited to assigned-content review. */
export function canUseImageStudio(role: WorkspaceRole): boolean {
  return role === 'workspace_owner' || role === 'workspace_admin' || role === 'workspace_member';
}
