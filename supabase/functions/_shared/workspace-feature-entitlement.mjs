/**
 * Workspace-level feature override lookup for the legacy foundation.
 * feature_entitlements is the single source of truth; a missing row means the
 * workspace plan's default applies, while an explicit disabled row denies use.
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
    enabled: data?.enabled !== false,
    limit: typeof data?.limit_value === "number" ? data.limit_value : null,
  };
}
