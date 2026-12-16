export const WORKSPACE_ROLES = [
  'workspace_owner',
  'workspace_admin',
  'workspace_member',
  'workspace_client',
] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export interface WorkspaceMembership {
  workspaceId: string;
  role: WorkspaceRole;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  plan: string;
  role: WorkspaceRole;
}

export type WorkspaceContextStatus =
  | 'loading'
  | 'ready'
  | 'no-workspace'
  | 'signed-out'
  | 'unconfigured'
  | 'error';

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === 'string' && (WORKSPACE_ROLES as readonly string[]).includes(value);
}

/**
 * Normalize the legacy Hosted Staging membership vocabulary at the read
 * boundary. The value comes specifically from workspace_members.role; never
 * pass profiles.role through this adapter.
 */
export function normalizeWorkspaceRole(value: unknown): WorkspaceRole | null {
  const aliases: Record<string, WorkspaceRole> = {
    owner: 'workspace_owner',
    admin: 'workspace_admin',
    member: 'workspace_member',
    client: 'workspace_client',
  };
  if (isWorkspaceRole(value)) return value;
  return typeof value === 'string' ? aliases[value] ?? null : null;
}

/**
 * Resolve an active workspace only from the authenticated user's membership
 * rows. The profiles.role and workspaces.owner_id fields are intentionally
 * absent from this contract.
 */
export function resolveWorkspaceSummaries(
  memberships: readonly { workspace_id: string; role: string }[],
  workspaces: readonly { id: string; name: string; plan: string }[],
): WorkspaceSummary[] {
  const byId = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
  const resolved: WorkspaceSummary[] = [];

  for (const membership of memberships) {
    const role = normalizeWorkspaceRole(membership.role);
    if (!role) continue;
    const workspace = byId.get(membership.workspace_id);
    if (!workspace) continue;
    resolved.push({
      id: workspace.id,
      name: workspace.name,
      plan: workspace.plan,
      role,
    });
  }

  return resolved;
}

/** Never guess when the user belongs to more than one workspace. */
export function getInitialActiveWorkspaceId(workspaces: readonly WorkspaceSummary[]): string | null {
  return workspaces.length === 1 ? workspaces[0].id : null;
}

/** Selection is valid only while the user has a corresponding membership. */
export function resolveSelectedWorkspaceId(
  requestedId: string | null,
  workspaces: readonly WorkspaceSummary[],
): string | null {
  if (!requestedId) return getInitialActiveWorkspaceId(workspaces);
  return workspaces.some((workspace) => workspace.id === requestedId) ? requestedId : null;
}

/** Hide a previously loaded account's data until the current user's lookup resolves. */
export function isWorkspaceContextCurrent(resolvedForUserId: string | null, currentUserId: string | null): boolean {
  return resolvedForUserId === currentUserId;
}
