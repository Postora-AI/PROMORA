import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildSyncRequestBody, parseSyncPageResult, resolveReleaseCursor } from "./meta-insights-scheduler-core.mjs";

const env = (name: string) => Deno.env.get(name) ?? "";
const PAGE_SIZE = 10;
const LEASE_SECONDS = 180;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store", "referrer-policy": "no-referrer" },
});
function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function configured() {
  return !!env("SUPABASE_URL") && !!env("SUPABASE_SERVICE_ROLE_KEY") &&
    !!env("META_INSIGHTS_SYNC_SECRET") && !!env("META_INSIGHTS_SCHEDULER_SECRET");
}
function admin() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!configured()) return json({ error: "scheduler_not_configured" }, 503);
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const suppliedSecret = request.headers.get("x-meta-insights-scheduler-secret") ?? "";
  if (!constantTimeEqual(bearer, env("SUPABASE_SERVICE_ROLE_KEY")) ||
      !constantTimeEqual(suppliedSecret, env("META_INSIGHTS_SCHEDULER_SECRET"))) {
    return json({ error: "unauthorized" }, 401);
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 1024) return json({ error: "payload_too_large" }, 413);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 1024) return json({ error: "payload_too_large" }, 413);
    const body = raw ? JSON.parse(raw) : {};
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length) {
      return json({ error: "invalid_payload" }, 400);
    }
  } catch { return json({ error: "invalid_json" }, 400); }

  const db = admin();
  const { data: claimRows, error: claimError } = await db.rpc("claim_meta_insights_sync_lease", {
    p_lease_seconds: LEASE_SECONDS,
  });
  if (claimError) return json({ error: "scheduler_state_unavailable" }, 503);
  if (!Array.isArray(claimRows) || claimRows.length !== 1) {
    return json({ error: "scheduler_busy" }, 409);
  }

  let cursor: string | null = claimRows[0].cursor_after_id ?? null;
  let persistedCursor: string | null = cursor;
  let pages = 0;
  let accounts = 0;
  let observations = 0;
  let failedAccounts = 0;
  let lastError: string | null = null;
  const endpoint = env("SUPABASE_URL").replace(/\/$/, "") + "/functions/v1/meta-insights-sync";

  try {
    while (pages < 1) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "authorization": "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"),
          "x-meta-insights-secret": env("META_INSIGHTS_SYNC_SECRET"),
        },
        body: JSON.stringify(buildSyncRequestBody(cursor, PAGE_SIZE)),
        signal: AbortSignal.timeout(115_000),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        lastError = typeof payload?.error === "string" ? payload.error : "sync_worker_http_error";
        break;
      }
      const page = parseSyncPageResult(payload);
      pages++;
      accounts += page.accounts;
      observations += page.observations;
      failedAccounts += page.failedAccounts;
      cursor = page.nextCursor;
      const now = new Date().toISOString();
      const { error: progressError } = await db.from("meta_insights_sync_state").update({
        cursor_after_id: cursor,
        last_error_code: page.failedAccounts ? "partial_account_failures" : null,
        last_accounts_processed: accounts,
        last_failed_accounts: failedAccounts,
        last_completed_at: cursor === null ? now : undefined,
        lease_expires_at: new Date(Date.now() + LEASE_SECONDS * 1000).toISOString(),
        updated_at: now,
      }).eq("singleton", true);
      if (progressError) {
        lastError = "scheduler_progress_write_failed";
        break;
      }
      persistedCursor = cursor;
      if (cursor === null) break;
    }
  } catch {
    lastError = "sync_worker_request_failed";
  }

  const finishedAt = new Date().toISOString();
  const { error: releaseError } = await db.from("meta_insights_sync_state").update({
    cursor_after_id: resolveReleaseCursor(persistedCursor, cursor, lastError !== "scheduler_progress_write_failed"),
    lease_expires_at: null,
    last_error_code: lastError ?? (failedAccounts ? "partial_account_failures" : null),
    last_accounts_processed: accounts,
    last_failed_accounts: failedAccounts,
    updated_at: finishedAt,
  }).eq("singleton", true);
  if (releaseError) return json({ error: "scheduler_release_failed", pages, accounts, observations }, 503);
  if (lastError) return json({ error: lastError, pages, accounts, observations, failed_accounts: failedAccounts, more_pending: cursor !== null }, 502);
  return json({
    ok: failedAccounts === 0,
    pages,
    accounts,
    observations,
    failed_accounts: failedAccounts,
    more_pending: cursor !== null,
    next_account_cursor: cursor,
  }, failedAccounts ? 207 : 200);
});
