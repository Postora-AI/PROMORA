export const WORKSPACE_ROLES = Object.freeze([
  'workspace_owner',
  'workspace_admin',
  'workspace_member',
  'workspace_client',
]);

export function isWorkspaceRole(value) {
  return typeof value === 'string' && WORKSPACE_ROLES.includes(value);
}

/**
 * Workspace context is derived exclusively from the authenticated user's
 * workspace_members rows. Never infer access from profiles.role or owner_id.
 */
export function resolveWorkspaceSummaries(memberships, workspaces) {
  const byId = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  const resolved = [];
  const seen = new Set();

  for (const membership of memberships) {
    if (!isWorkspaceRole(membership.role) || seen.has(membership.workspace_id)) continue;
    const workspace = byId.get(membership.workspace_id);
    if (!workspace || typeof workspace.name !== 'string') continue;
    seen.add(membership.workspace_id);
    resolved.push({
      id: workspace.id,
      name: workspace.name,
      plan: typeof workspace.plan === 'string' ? workspace.plan : 'free',
      role: membership.role,
    });
  }
  return resolved;
}

export function getInitialActiveWorkspaceId(workspaces) {
  return workspaces.length === 1 ? workspaces[0].id : null;
}

export function resolveSelectedWorkspaceId(requestedId, workspaces) {
  if (!requestedId) return getInitialActiveWorkspaceId(workspaces);
  return workspaces.some((workspace) => workspace.id === requestedId) ? requestedId : null;
}

export function isWorkspaceContextCurrent(resolvedForUserId, currentUserId) {
  return resolvedForUserId === currentUserId;
}
