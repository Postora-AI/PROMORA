import { checkStagingFeatureEntitlement } from "./staging-feature-entitlement.mjs";

const isMissingRelation = (error) =>
  error?.code === "42P01" || error?.code === "PGRST205";

const isMissingFunction = (error) =>
  error?.code === "42883" || error?.code === "PGRST202";

/**
 * Use the repository's explicit feature_entitlements allow-list when present.
 * On hosted Staging only, fall back to the separately-defined workspace/user
 * JSONB override contract. The fallback is attempted only for a missing
 * relation; all other errors fail closed.
 */
export async function checkWorkspaceFeatureEntitlement(admin, workspaceId, feature, userId) {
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

  if (!isMissingRelation(foundation.error) || typeof userId !== "string" || !userId) {
    return { ok: false, enabled: false, limit: null };
  }

  const staging = await checkStagingFeatureEntitlement(admin, workspaceId, userId, feature);
  return {
    ok: staging.ok === true,
    enabled: staging.ok === true && staging.enabled === true,
    limit: null,
    source: staging.source,
  };
}

/**
 * Prefer the repository's bulk recovery RPC. On hosted Staging, fall back only
 * when that RPC is absent and call the existing singular, row-locked recovery
 * RPC for each pending request older than the database function's five-minute
 * threshold. The SQL function owns all refund/ledger writes.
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
