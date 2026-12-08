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
