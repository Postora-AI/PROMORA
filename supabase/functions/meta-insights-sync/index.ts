import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { decryptMetaToken, isValidMetaGraphVersion } from "../meta-oauth/meta-security.mjs";
import { graphErrorCode, metricsForPlatform, normalizeDateRange, normalizeInsightsPayload, safeNextPage } from "./meta-insights-core.mjs";

const env = (name: string) => Deno.env.get(name) ?? "";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store", "referrer-policy": "no-referrer" },
});
function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function configured() {
  return !!env("SUPABASE_URL") && !!env("SUPABASE_SERVICE_ROLE_KEY") &&
    !!env("META_TOKEN_ENCRYPTION_KEY") && !!env("META_APP_SECRET") && !!env("META_INSIGHTS_SYNC_SECRET") &&
    isValidMetaGraphVersion(env("META_GRAPH_API_VERSION"));
}
function admin() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
async function metaAppSecretProof(token: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env("META_APP_SECRET")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}
async function graphJson(url: URL, token: string): Promise<Record<string, unknown>> {
  url.searchParams.set("access_token", token);
  url.searchParams.set("appsecret_proof", await metaAppSecretProof(token));
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const body = await response.json().catch(() => null);
    if (response.ok && body && !body.error) return body as Record<string, unknown>;
    const code = graphErrorCode(body);
    if ((response.status === 429 || response.status >= 500 || code === 4 || code === 17 || code === 80001 || code === 80002) && attempt < 2) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "");
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(5_000, retryAfter * 1_000)
        : 500 * (2 ** attempt);
      await new Promise(resolve => setTimeout(resolve, delay));
      continue;
    }
    throw new Error(code === 190 ? "provider_token_invalid" : code === 200 ? "provider_permission_denied" : code === 4 || code === 17 || code === 80001 || code === 80002 ? "provider_rate_limited" : "provider_request_failed");
  }
  throw new Error("provider_request_failed");
}
async function fetchMetricPages(accountId: string, platform: string, token: string, range: ReturnType<typeof normalizeDateRange>) {
  const version = env("META_GRAPH_API_VERSION");
  const metrics = metricsForPlatform(platform).join(",");
  const first = new URL("https://graph.facebook.com/" + version + "/" + encodeURIComponent(accountId) + "/insights");
  first.searchParams.set("metric", metrics);
  first.searchParams.set("period", "day");
  first.searchParams.set("since", String(range.sinceUnix));
  first.searchParams.set("until", String(range.untilUnix));
  let next: URL | null = first;
  const observations: ReturnType<typeof normalizeInsightsPayload> = [];
  let pages = 0;
  while (next && pages < 12) {
    const body = await graphJson(next, token);
    observations.push(...normalizeInsightsPayload(body, platform));
    const paging = body.paging as Record<string, unknown> | undefined;
    const nextValue = typeof paging?.next === "string" ? paging.next : null;
    if (nextValue && !safeNextPage(nextValue, version)) throw new Error("provider_pagination_url_invalid");
    next = nextValue ? new URL(nextValue) : null;
    pages++;
  }
  if (next) throw new Error("provider_pagination_limit");
  return observations;
}
Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!configured()) return json({ error: "sync_not_configured" }, 503);
  const serviceBearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const sharedSecret = request.headers.get("x-meta-insights-secret") ?? "";
  if (!constantTimeEqual(serviceBearer, env("SUPABASE_SERVICE_ROLE_KEY")) ||
      !constantTimeEqual(sharedSecret, env("META_INSIGHTS_SYNC_SECRET"))) {
    return json({ error: "unauthorized" }, 401);
  }
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > 2048) return json({ error: "payload_too_large" }, 413);
  let input: Record<string, unknown> = {};
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > 2048) return json({ error: "payload_too_large" }, 413);
    const value = JSON.parse(rawBody);
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(value).some(key => !["since", "until", "social_account_id"].includes(key))) {
      return json({ error: "invalid_payload" }, 400);
    }
    input = value as Record<string, unknown>;
  } catch { return json({ error: "invalid_json" }, 400); }
  let range: ReturnType<typeof normalizeDateRange>;
  try {
    if ((input.since !== undefined && typeof input.since !== "string") ||
        (input.until !== undefined && typeof input.until !== "string") ||
        (input.social_account_id !== undefined && (typeof input.social_account_id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.social_account_id)))) throw new Error("invalid_date_range");
    range = normalizeDateRange({ since: input.since as string | undefined, until: input.until as string | undefined });
  } catch { return json({ error: "invalid_date_range" }, 400); }

  const db = admin();
  let accountQuery = db.from("social_accounts")
    .select("id,workspace_id,platform,external_account_id,status")
    .eq("status", "connected").in("platform", ["facebook", "instagram"]);
  if (input.social_account_id) accountQuery = accountQuery.eq("id", input.social_account_id);
  const { data: accounts, error: accountError } = await accountQuery.limit(100);
  if (accountError) return json({ error: "account_lookup_failed" }, 503);
  if (!accounts?.length) return json({ ok: true, range: { since: range.since, until: range.until }, accounts: 0, observations: 0, failures: [] });

  const ids = accounts.map(account => account.id);
  const { data: vaultRows, error: vaultError } = await db.from("social_token_vault")
    .select("social_account_id,workspace_id,encrypted_token").in("social_account_id", ids);
  if (vaultError) return json({ error: "token_vault_lookup_failed" }, 503);
  const vault = new Map((vaultRows ?? []).map(row => [row.social_account_id, row]));
  let observationCount = 0;
  const failures: Array<{ account_id: string; code: string }> = [];

  for (const account of accounts) {
    try {
      const tokenRow = vault.get(account.id);
      if (!tokenRow || tokenRow.workspace_id !== account.workspace_id) throw new Error("token_unavailable");
      const accessToken = await decryptMetaToken(tokenRow.encrypted_token, env("META_TOKEN_ENCRYPTION_KEY"));
      const observations = await fetchMetricPages(account.external_account_id, account.platform, accessToken, range);
      for (const item of observations) {
        const { error } = await db.rpc("upsert_social_metric_snapshot", {
          p_workspace_id: account.workspace_id,
          p_social_account_id: account.id,
          p_provider: account.platform,
          p_provider_object_type: "account",
          p_provider_object_id: account.external_account_id,
          p_metric_key: item.metric_key,
          p_metric_value: item.metric_value,
          p_observed_at: item.observed_at,
          p_period_start: item.period_start,
          p_period_end: item.period_end,
          p_source_api: "meta_graph",
        });
        if (error) throw new Error("metric_persist_failed");
        observationCount++;
      }
    } catch (error) {
      const code = error instanceof Error && /^[a-z_]{3,64}$/.test(error.message)
        ? error.message : "account_sync_failed";
      failures.push({ account_id: account.id, code });
    }
  }
  return json({
    ok: failures.length === 0,
    range: { since: range.since, until: range.until },
    accounts: accounts.length,
    observations: observationCount,
    failed_accounts: failures.length,
    failures,
  }, failures.length ? 207 : 200);
});
