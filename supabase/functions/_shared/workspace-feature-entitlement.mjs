/**
 * Workspace-level feature override lookup for the legacy foundation.
 * feature_entitlements is the explicit allow-list for AI features. A missing
 * row fails closed (disabled); plan defaults are not defined in the foundation
 * schema and must not be inferred here.
 */
export async function checkWorkspaceFeatureEntitlement(admin, workspaceId, feature) {
  const { data, error } = await admin
    .from("feature_entitlements")
    .select("enabled,limit_value")
    .eq("workspace_id", workspaceId)
    .eq("feature", feature)
    .maybeSingle();

  if (error) return { ok: false, enabled: false, limit: null };
  return {
    ok: true,
    enabled: data?.enabled === true,
    limit: typeof data?.limit_value === "number" ? data.limit_value : null,
  };
}
