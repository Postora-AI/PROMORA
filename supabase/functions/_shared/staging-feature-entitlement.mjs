/**
 * Adapter for the live PROMORA Staging entitlement schema.
 *
 * Live Staging stores per-user and per-workspace overrides in JSONB
 * feature_overrides. This is intentionally separate from the legacy
 * feature_entitlements adapter used by the disposable 001-007 schema.
 *
 * Precedence: explicit user false denies; explicit user true allows and
 * overrides a workspace false; otherwise only explicit workspace true allows.
 * Missing rows/keys and malformed values fail closed. Lookup errors fail closed.
 */
export function resolveStagingFeatureEntitlement(userOverrides, workspaceOverrides, feature) {
  const userHasFeature = userOverrides != null
    && Object.prototype.hasOwnProperty.call(userOverrides, feature);
  const workspaceHasFeature = workspaceOverrides != null
    && Object.prototype.hasOwnProperty.call(workspaceOverrides, feature);
  const userFeature = userHasFeature ? userOverrides[feature] : undefined;
  const workspaceFeature = workspaceHasFeature ? workspaceOverrides[feature] : undefined;

  // A present but malformed override is not equivalent to an absent key.
  // Fail closed rather than allowing a workspace grant to mask a bad user value.
  if ((userHasFeature && typeof userFeature !== "boolean")
    || (workspaceHasFeature && typeof workspaceFeature !== "boolean")) {
    return { ok: false, enabled: false, source: "invalid_override_value" };
  }
  if (userFeature === false) return { ok: true, enabled: false, source: "user" };
  if (userFeature === true) return { ok: true, enabled: true, source: "user" };
  if (workspaceFeature === true) return { ok: true, enabled: true, source: "workspace" };
  return { ok: true, enabled: false, source: "default_deny" };
}

/**
 * Reads the live Staging JSONB override rows using a service-role client.
 * Feature names are allow-listed to prevent arbitrary JSON paths.
 */
export async function checkStagingFeatureEntitlement(admin, workspaceId, userId, feature) {
  const featureKeys = new Set(["ai_agent", "ai_image", "ai_video"]);
  if (!featureKeys.has(feature)) return { ok: false, enabled: false, source: "invalid_feature" };
  const [{ data: userRow, error: userError }, { data: workspaceRow, error: workspaceError }] =
    await Promise.all([
      admin.from("user_entitlements").select("feature_overrides").eq("user_id", userId).maybeSingle(),
      admin.from("workspace_entitlements").select("feature_overrides").eq("workspace_id", workspaceId).maybeSingle(),
    ]);
  if (userError || workspaceError) return { ok: false, enabled: false, source: "lookup_error" };

  const userOverrides = userRow?.feature_overrides;
  const workspaceOverrides = workspaceRow?.feature_overrides;
  if ((userOverrides != null && (typeof userOverrides !== "object" || Array.isArray(userOverrides)))
    || (workspaceOverrides != null && (typeof workspaceOverrides !== "object" || Array.isArray(workspaceOverrides)))) {
    return { ok: false, enabled: false, source: "invalid_override_shape" };
  }
  return resolveStagingFeatureEntitlement(userOverrides, workspaceOverrides, feature);
}
