/**
 * Workspace membership role adapter for the two supported schema lineages.
 * These aliases apply only to workspace_members.role, never profiles.role.
 */
const ROLE_ALIASES = Object.freeze({
  owner: "workspace_owner",
  admin: "workspace_admin",
  member: "workspace_member",
  client: "workspace_client",
  workspace_owner: "workspace_owner",
  workspace_admin: "workspace_admin",
  workspace_member: "workspace_member",
  workspace_client: "workspace_client",
});

export function normalizeWorkspaceMembershipRole(value) {
  return typeof value === "string" ? ROLE_ALIASES[value] ?? null : null;
}

export function canUseWorkspaceAi(role) {
  const normalized = normalizeWorkspaceMembershipRole(role);
  return normalized === "workspace_owner"
    || normalized === "workspace_admin"
    || normalized === "workspace_member";
}
