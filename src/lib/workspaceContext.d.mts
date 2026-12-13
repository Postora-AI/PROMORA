export const WORKSPACE_ROLES: readonly ['workspace_owner','workspace_admin','workspace_member','workspace_client'];
export type WorkspaceRole = typeof WORKSPACE_ROLES[number];
export interface WorkspaceSummary { id: string; name: string; plan: string; role: WorkspaceRole }
export function isWorkspaceRole(value: unknown): value is WorkspaceRole;
export function resolveWorkspaceSummaries(
  memberships: readonly { workspace_id: string; role: string }[],
  workspaces: readonly { id: string; name: string; plan?: string | null }[],
): WorkspaceSummary[];
export function getInitialActiveWorkspaceId(workspaces: readonly WorkspaceSummary[]): string | null;
export function resolveSelectedWorkspaceId(requestedId: string | null, workspaces: readonly WorkspaceSummary[]): string | null;
export function isWorkspaceContextCurrent(resolvedForUserId: string | null, currentUserId: string | null): boolean;
