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
  // Query with a one-minute safety margin; the database RPC itself enforces
  // the authoritative five-minute threshold using its own clock.
  const cutoff = new Date(now.getTime() - 6 * 60 * 1000).toISOString();
  const pageSize = 100;
  let recoveredCount = 0;

  // Always fetch the first page again after processing it. Successful recovery
  // changes status from pending to failed, so offset pagination would skip rows
  // as the filtered result set shrinks between pages.
  for (;;) {
    const page = await admin
      .from("ai_generation_requests")
      .select("request_id")
      .eq("workspace_id", workspaceId)
      .eq("status", "pending")
      .lt("updated_at", cutoff)
      .order("updated_at", { ascending: true })
      .order("request_id", { ascending: true })
      .range(0, pageSize - 1);

    if (page.error || !Array.isArray(page.data)) {
      return { ok: false, recoveredCount };
    }
    if (page.data.length === 0) break;

    let pageProgress = false;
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
      if (result?.recovered === true) {
        recoveredCount += 1;
        pageProgress = true;
      } else if (result?.outcome === "request_not_pending" || result?.outcome === "request_not_found") {
        pageProgress = true;
      } else {
        // Includes request_not_stale: stop rather than loop forever if the
        // application and database clocks disagree or the RPC contract drifts.
        return { ok: false, recoveredCount };
      }
    }

    if (!pageProgress) return { ok: false, recoveredCount };
  }

  return { ok: true, recoveredCount };
}

/**
 * Hosted Staging's consume RPC currently returns the selected pool's balance
 * before applying the debit, despite naming the field balance_after. Normalize
 * only this Staging lineage by verifying the ledger row. Unlimited usage has
 * delta=0 and is not decremented. The repository foundation RPC is unchanged.
 */
export async function resolveAiCreditBalanceAfter(admin, entitlement, debit, amount) {
  if (!entitlement?.source) {
    return {
      ok: Number.isFinite(debit?.balance_after),
      balance: debit?.balance_after ?? null,
    };
  }

  if (!debit?.transaction_id || !Number.isInteger(amount) || amount < 1
    || !Number.isFinite(debit?.balance_after)) {
    return { ok: false, balance: null };
  }

  const { data, error } = await admin
    .from("ai_credit_transactions")
    .select("delta,reason")
    .eq("id", debit.transaction_id)
    .maybeSingle();

  if (error || !data || !Number.isInteger(data.delta)) {
    return { ok: false, balance: null };
  }

  if (data.delta === 0 && typeof data.reason === "string" && data.reason.startsWith("unlimited_usage:")) {
    return { ok: true, balance: debit.balance_after };
  }

  if (data.delta !== -amount) {
    return { ok: false, balance: null };
  }

  return { ok: true, balance: debit.balance_after - amount };
}
