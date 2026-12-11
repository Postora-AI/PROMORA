import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (key: string) => Deno.env.get(key) ?? "";
const allowedOrigins = new Set([
  "https://promora-preview.jawadazimkhan.workers.dev",
  "https://promora-preview.pages.dev",
]);
const corsHeaders = (origin: string | null) => ({
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Pragma": "no-cache",
  "Referrer-Policy": "no-referrer",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  ...(origin && (allowedOrigins.has(origin) || /^https:\/\/[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(origin))
    ? { "Access-Control-Allow-Origin": origin } : {}),
});
const respond = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
const bearer = (request: Request) =>
  request.headers.get("Authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1] ?? null;
const admin = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
async function refreshAccessToken(refreshToken: string, appKey: string) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: appKey,
  });
  const response = await fetch("https://api.dropbox.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(12000),
  });
  const data = await response.json().catch(() => ({})) as {
    access_token?: string; expires_in?: number; error?: string; error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    const error = data.error === "invalid_grant" ? "dropbox_reconnect_required" : "dropbox_token_refresh_failed";
    throw new Error(error);
  }
  return { access_token: data.access_token, expires_in: data.expires_in ?? 14400 };
}
Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins.has(origin) && !/^https:\/\/[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(origin)) {
    return respond({ error: "origin_not_allowed" }, 403, null);
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "POST") return respond({ error: "method_not_allowed" }, 405, origin);
  const token = bearer(request);
  if (!token) return respond({ error: "unauthorized" }, 401, origin);
  const supabaseUrl = env("SUPABASE_URL"), anonKey = env("SUPABASE_ANON_KEY"), serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return respond({ error: "backend_not_configured" }, 503, origin);
  const auth = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return respond({ error: "unauthorized" }, 401, origin);
  let payload: Record<string, unknown>;
  try { payload = await request.json(); } catch { return respond({ error: "invalid_json" }, 400, origin); }
  const action = payload.action;
  const appKey = typeof payload.app_key === "string" ? payload.app_key.trim() : "";
  if (!appKey || appKey.length > 256) return respond({ error: "invalid_app_key" }, 400, origin);
  const db = admin();
  if (action === "disconnect") {
    const { error } = await db.rpc("delete_dropbox_refresh_token", { p_user_id: authData.user.id });
    if (error) return respond({ error: "disconnect_failed" }, 503, origin);
    return respond({ connected: false }, 200, origin);
  }
  if (action === "save") {
    const refreshToken = typeof payload.refresh_token === "string" ? payload.refresh_token : "";
    if (refreshToken.length < 20 || refreshToken.length > 8192) return respond({ error: "invalid_refresh_token" }, 400, origin);
    const { error } = await db.rpc("save_dropbox_refresh_token", {
      p_user_id: authData.user.id, p_refresh_token: refreshToken,
    });
    if (error) return respond({ error: "secure_token_storage_failed" }, 503, origin);
    try {
      const access = await refreshAccessToken(refreshToken, appKey);
      return respond({ connected: true, ...access }, 200, origin);
    } catch (error) {
      return respond({ error: error instanceof Error ? error.message : "dropbox_token_refresh_failed" }, 502, origin);
    }
  }
  if (action === "status") {
    const { data, error } = await db.rpc("get_dropbox_refresh_token", { p_user_id: authData.user.id });
    if (error) return respond({ error: "connection_lookup_failed" }, 503, origin);
    const row = Array.isArray(data) ? data[0] : null;
    const refreshToken = typeof row?.refresh_token === "string" ? row.refresh_token : "";
    if (!refreshToken) return respond({ connected: false }, 200, origin);
    try {
      const access = await refreshAccessToken(refreshToken, appKey);
      return respond({ connected: true, ...access }, 200, origin);
    } catch (error) {
      return respond({ connected: false, reconnect_required: true, error: error instanceof Error ? error.message : "dropbox_token_refresh_failed" }, 200, origin);
    }
  }
  return respond({ error: "invalid_action" }, 400, origin);
});
