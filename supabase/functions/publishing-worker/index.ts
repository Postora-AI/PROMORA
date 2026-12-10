import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import type { Database } from "../../../src/lib/database.types.ts";
import { decryptMetaToken } from "./token-crypto.mjs";

const env = (name: string) => Deno.env.get(name) ?? "";
const GRAPH_VERSION = env("META_GRAPH_API_VERSION");
const MAX_JOBS = 5;
const LEASE_SECONDS = 180;
const ALLOWED_ORIGINS = new Set((env("PROMORA_ALLOWED_ORIGINS") || "https://promora-preview.pages.dev").split(",").map(v => v.trim()).filter(Boolean));

function requiredString(record: Record<string, unknown>, key: string): string { const value = record[key]; if (typeof value !== "string" || !value) throw new Error("invalid_job_payload"); return value; }
function secretMatches(actual: string | null, expected: string) {
  if (!actual || !expected) return false;
  const a = new TextEncoder().encode(actual), b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
function json(body: unknown, status = 200, origin: string | null = null) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin" });
  if (origin && ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}
function captionFor(content: Record<string, unknown>) {
  const parts = [content.caption, content.hashtags].filter(v => typeof v === "string" && v.trim()).map(v => (v as string).trim());
  return parts.join("\n\n").slice(0, 2200);
}
function graphUrl(path: string) {
  if (!/^v\d{1,3}\.\d{1,2}$/.test(GRAPH_VERSION)) throw new Error("provider_not_configured");
  return `https://graph.facebook.com/${GRAPH_VERSION}/${path}`;
}
async function graphPost(path: string, values: Record<string, string>) {
  let response: Response;
  try {
    response = await fetch(graphUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(values),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    // Meta may have accepted the POST before a timeout or connection reset.
    // Treat the outcome as ambiguous and never retry automatically.
    throw new Error("provider_timeout_ambiguous");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error || typeof data.id !== "string") {
    const code = Number(data?.error?.code);
    if (code === 190) throw new Error("token_expired");
    if (code === 4 || code === 17 || code === 32 || response.status === 429) throw new Error("provider_rate_limited");
    if (response.status >= 500) throw new Error("provider_timeout_ambiguous");
    throw new Error("provider_permanent");
  }
  return data as Record<string, unknown>;
}
async function graphGet(path: string, params: Record<string, string>) {
  const url = new URL(graphUrl(path));
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) throw new Error("provider_temporary");
  return data as Record<string, unknown>;
}
async function loadToken(db: ReturnType<typeof createClient<Database>>, account: Record<string, unknown>) {
  const tokenRef = requiredString(account, "token_ref"), accountId = requiredString(account, "id"), workspaceId = requiredString(account, "workspace_id");
  const { data, error } = await db.from("social_token_vault").select("encrypted_token").eq("id", tokenRef).eq("social_account_id", accountId).eq("workspace_id", workspaceId).maybeSingle();
  if (error || typeof data?.encrypted_token !== "string") throw new Error("token_missing");
  return await decryptMetaToken(data.encrypted_token, env("META_TOKEN_ENCRYPTION_KEY"));
}
async function mediaUrl(db: ReturnType<typeof createClient<Database>>, content: Record<string, unknown>) {
  if (content.media_asset_id == null) return null;
  const mediaAssetId = requiredString(content, "media_asset_id"), workspaceId = requiredString(content, "workspace_id");
  const { data: media, error } = await db.from("media_assets").select("id,workspace_id,kind,storage_key").eq("id", mediaAssetId).eq("workspace_id", workspaceId).maybeSingle();
  if (error || !media || typeof media.storage_key !== "string") throw new Error("media_missing");
  const { data: inspection } = await db.from("media_asset_inspections").select("validation_status,detected_content_type").eq("media_id", media.id).eq("workspace_id", workspaceId).maybeSingle();
  if (inspection?.validation_status !== "validated") throw new Error("media_not_validated");
  const { data: signed, error: signError } = await db.storage.from("workspace-media").createSignedUrl(media.storage_key, 300);
  if (signError || !signed?.signedUrl) throw new Error("media_url_unavailable");
  return { url: signed.signedUrl as string, kind: media.kind as string, mime: inspection.detected_content_type as string };
}
async function publishInstagram(account: Record<string, unknown>, token: string, content: Record<string, unknown>, media: {url:string;kind:string;mime:string} | null) {
  const id = String(account.external_account_id);
  const caption = captionFor(content);
  let container: Record<string, unknown>;
  if (media?.kind === "image") {
    if (!media.mime.startsWith("image/")) throw new Error("media_rejected");
    container = await graphPost(`${id}/media`, { image_url: media.url, caption, access_token: token });
  } else if (media?.kind === "video") {
    if (media.mime !== "video/mp4") throw new Error("media_rejected");
    container = await graphPost(`${id}/media`, { media_type: "REELS", video_url: media.url, caption, share_to_feed: "true", access_token: token });
  } else if (!media) {
    throw new Error("media_rejected");
  } else {
    throw new Error("media_rejected");
  }
  const containerId = String(container.id);
  if (media.kind === "video") {
    let ready = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      const status = await graphGet(containerId, { fields: "status_code", access_token: token });
      if (status.status_code === "FINISHED") { ready = true; break; }
      if (status.status_code === "ERROR" || status.status_code === "EXPIRED") throw new Error("media_rejected");
    }
    if (!ready) throw new Error("provider_temporary");
  }
  const published = await graphPost(`${id}/media_publish`, { creation_id: containerId, access_token: token });
  let permalink: string | null = null;
  try {
    const detail = await graphGet(String(published.id), { fields: "permalink", access_token: token });
    if (typeof detail.permalink === "string") permalink = detail.permalink;
  } catch { /* Provider post ID is authoritative; permalink is optional. */ }
  return { id: String(published.id), permalink };
}
async function publishFacebook(account: Record<string, unknown>, token: string, content: Record<string, unknown>, media: {url:string;kind:string;mime:string} | null) {
  const id = String(account.external_account_id);
  const caption = captionFor(content);
  if (media?.kind === "image" && media.mime.startsWith("image/")) {
    const result = await graphPost(`${id}/photos`, { url: media.url, caption, access_token: token });
    return { id: String(result.post_id ?? result.id), permalink: null };
  }
  if (media?.kind === "video" && media.mime === "video/mp4") {
    const result = await graphPost(`${id}/videos`, { file_url: media.url, description: caption, access_token: token });
    return { id: String(result.id), permalink: null };
  }
  if (media) throw new Error("media_rejected");
  const result = await graphPost(`${id}/feed`, { message: caption, access_token: token });
  return { id: String(result.id), permalink: null };
}
async function processJob(db: ReturnType<typeof createClient<Database>>, job: Record<string, unknown>) {
  const workspaceId = requiredString(job, "workspace_id"), jobId = requiredString(job, "id"), leaseToken = requiredString(job, "lease_token");
  const contentId = requiredString(job, "content_id"), socialAccountId = requiredString(job, "social_account_id");
  try {
    const { data: content, error: contentError } = await db.from("content_items").select("id,workspace_id,title,caption,hashtags,platform,content_type,status,media_asset_id,publishing_mode").eq("id", contentId).eq("workspace_id", workspaceId).maybeSingle();
    if (contentError || !content || content.status !== "scheduled") throw new Error("content_unavailable");
    const { data: account, error: accountError } = await db.from("social_accounts").select("id,workspace_id,platform,external_account_id,token_ref,publishing_mode,status").eq("id", socialAccountId).eq("workspace_id", workspaceId).maybeSingle();
    if (accountError || !account || account.status !== "connected") throw new Error("account_unavailable");
    if (content.platform !== account.platform) throw new Error("platform_mismatch");
    if (content.publishing_mode === "approval_required" || account.publishing_mode === "approval_required") {
      const { data: review } = await db.from("content_reviews").select("decision").eq("workspace_id", workspaceId).eq("content_item_id", content.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
      if (review?.decision !== "approved") throw new Error("approval_revoked");
    }
    const token = await loadToken(db, account);
    const media = await mediaUrl(db, content);
    const result = account.platform === "instagram"
      ? await publishInstagram(account, token, content, media)
      : account.platform === "facebook"
        ? await publishFacebook(account, token, content, media)
        : (() => { throw new Error("platform_unsupported"); })();
    const { data: completed, error: completeError } = await db.rpc("complete_publishing_job", {
      p_job_id: jobId, p_workspace_id: workspaceId, p_lease_token: leaseToken,
      p_provider_post_id: result.id, p_provider_permalink: result.permalink ?? undefined,
    });
    if (completeError || completed !== true) throw new Error("provider_timeout_ambiguous");
    return "published";
  } catch (error) {
    const code = error instanceof Error ? error.message : "provider_error";
    const safeCode = ["token_expired","token_missing","media_missing","media_not_validated","media_url_unavailable","media_rejected","approval_revoked","content_unavailable","account_unavailable","platform_mismatch","platform_unsupported","provider_rate_limited","provider_temporary","provider_permanent","provider_timeout_ambiguous"].includes(code) ? code : "provider_error";
    const retry = safeCode === "provider_rate_limited" ? 120 : safeCode === "provider_temporary" ? 60 : null;
    await db.rpc("fail_publishing_job", {
      p_job_id: jobId, p_workspace_id: workspaceId, p_lease_token: leaseToken,
      p_error_code: safeCode, p_retry_after_seconds: retry ?? undefined,
    });
    return safeCode;
  }
}
Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "origin_not_allowed" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": origin ?? "", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Vary": "Origin" } });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ error: "worker_unavailable" }, 503, origin);
  const db = createClient<Database>(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: expectedSecret, error: secretError } = await db.rpc("get_publishing_worker_secret");
  if (secretError || typeof expectedSecret !== "string" || !secretMatches(request.headers.get("x-publishing-worker-secret"), expectedSecret)) {
    return json({ error: "worker_forbidden" }, 403, origin);
  }
  const { data: claimed, error } = await db.rpc("claim_due_publishing_jobs", { p_limit: MAX_JOBS, p_lease_seconds: LEASE_SECONDS });
  if (error) return json({ error: "queue_claim_failed" }, 503, origin);
  const outcomes: string[] = [];
  for (const job of (claimed ?? []) as Record<string, unknown>[]) outcomes.push(await processJob(db, job));
  return json({ claimed: outcomes.length, outcomes }, 200, origin);
});
