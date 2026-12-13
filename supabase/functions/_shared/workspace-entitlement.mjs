/** Read the live Staging user/workspace feature override contract. */
export async function checkWorkspaceFeatureEntitlement(admin, userId, workspaceId, feature) {
  const [{ data: userRow, error: userError }, { data: workspaceRow, error: workspaceError }] = await Promise.all([
    admin.from("user_entitlements").select("feature_overrides").eq("user_id", userId).maybeSingle(),
    admin.from("workspace_entitlements").select("feature_overrides").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (userError || workspaceError) return { ok: false, enabled: false };
  const userOverride = userRow?.feature_overrides?.[feature];
  const workspaceOverride = workspaceRow?.feature_overrides?.[feature];
  return { ok: true, enabled: userOverride !== false && (userOverride === true || workspaceOverride !== false) };
}
