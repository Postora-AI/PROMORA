/**
 * AI entitlement and stale-request compatibility for the two PROMORA schema
 * lineages currently in use.
 *
 * Repository foundation: feature_entitlements + bulk stale-recovery RPC.
 * Hosted Staging: workspace_entitlements.feature_overrides + singular
 * recover_stale_ai_generation_request RPC. Missing/unknown contracts fail
 * closed; this module never creates entitlements or credits.
 */

const isMissingRelation = (error) =>
  error?.code === "42P01" || error?.code === "PGRST205";

const isMissingFunction = (error) =>
  error?.code === "42883" || error?.code === "PGRST202";

const validOverrides = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export async function checkWorkspaceFeatureEntitlement(admin, workspaceId, feature) {
  const foundation = await admin
    .from("feature_entitlements")
    .select("enabled,limit_value")
    .eq("workspace_id", workspaceId)
    .eq("feature", feature)
    .maybeSingle();

  if (!foundation.error) {
    return {
      ok: true,
      enabled: foundation.data?.enabled === true,
      limit: typeof foundation.data?.limit_value === "number" ? foundation.data.limit_value : null,
    };
  }

  // Only fall back when the relation itself is absent. Permission, network,
  // and other unexpected failures must not silently change the access policy.
  if (!isMissingRelation(foundation.error)) {
    return { ok: false, enabled: false, limit: null };
  }

  const staging = await admin
    .from("workspace_entitlements")
    .select("feature_overrides")
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (staging.error) return { ok: false, enabled: false, limit: null };

  const overrides = staging.data?.feature_overrides;
  return {
    ok: true,
    enabled: validOverrides(overrides) && overrides[feature] === true,
    limit: null,
  };
}

/**
 * Prefer the repository's bulk RPC. On the Staging lineage, fall back only
 * when that function is absent, then invoke the existing locked single-request
 * recovery RPC for each pending request older than its five-minute cutoff.
 * The database RPC rechecks status/age under row lock, so this scan is safe
 * against concurrent workers. No ledger writes are performed by this JS code.
 */
export async function recoverStaleAiGenerationRequests(admin, workspaceId, options = {}) {
  const bulk = await admin.rpc("recover_stale_ai_generation_requests", {
    p_workspace_id: workspaceId,
  });

  if (!bulk.error) return { ok: true, recoveredCount: null };
  if (!isMissingFunction(bulk.error)) return { ok: false, recoveredCount: 0 };

  const now = typeof options.now === "function" ? options.now() : new Date();
  const cutoff = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
  const pageSize = 100;
  let recoveredCount = 0;

  for (let offset = 0; ; offset += pageSize) {
    const page = await admin
      .from("ai_generation_requests")
      .select("request_id")
      .eq("workspace_id", workspaceId)
      .eq("status", "pending")
      .lt("updated_at", cutoff)
      .order("updated_at", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (page.error || !Array.isArray(page.data)) {
      return { ok: false, recoveredCount };
    }

    for (const row of page.data) {
      if (typeof row?.request_id !== "string" || !row.request_id) {
        return { ok: false, recoveredCount };
      }
      const single = await admin.rpc("recover_stale_ai_generation_request", {
        p_workspace_id: workspaceId,
        p_request_id: row.request_id,
      });
      if (single.error) return { ok: false, recoveredCount };
      const result = Array.isArray(single.data) ? single.data[0] : single.data;
      if (result?.recovered === true) recoveredCount += 1;
    }

    if (page.data.length < pageSize) break;
  }

  return { ok: true, recoveredCount };
}
