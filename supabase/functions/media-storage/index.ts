import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { detectMediaContentType, isMediaContentTypeAllowed } from "./media-validation.mjs";

const BUCKET = "workspace-media";
const MAX_BODY_BYTES = 8192;
const MAX_FILE_BYTES = 52_428_800;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIME_BY_KIND: Record<string, string[]> = {
  image: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  video: ["video/mp4", "video/quicktime"],
  brief: ["application/pdf"],
};
const allowedOrigins = new Set(
  (Deno.env.get("PROMORA_ALLOWED_ORIGINS") ?? "https://promora-preview.pages.dev,https://promora-preview.jawadazimkhan.workers.dev,http://localhost:5173")
    .split(",").map((value) => value.trim()).filter(Boolean),
);
const isAllowedOrigin = (origin: string) => allowedOrigins.has(origin)
  || /^https:\/\/[a-f0-9]{8}-promora-preview\.jawadazimkhan\.workers\.dev$/i.test(origin);

function response(body: Record<string, unknown>, status: number, origin: string | null) {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
  });
  if (origin && isAllowedOrigin(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin)) return response({ error: "origin_not_allowed" }, 403, null);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400",
    ...(origin && isAllowedOrigin(origin) ? { "Access-Control-Allow-Origin": origin } : {}), "Vary": "Origin",
  }});
  if (req.method !== "POST") return response({ error: "method_not_allowed" }, 405, origin);

  const auth = req.headers.get("Authorization") ?? "";
  const match = auth.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return response({ error: "unauthorized" }, 401, origin);
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !serviceKey) return response({ error: "media_service_unavailable" }, 503, origin);

  const length = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return response({ error: "payload_too_large" }, 413, origin);
  let raw: string;
  try { raw = await req.text(); } catch { return response({ error: "invalid_request" }, 400, origin); }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return response({ error: "payload_too_large" }, 413, origin);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    body = parsed as Record<string, unknown>;
  } catch { return response({ error: "invalid_json" }, 400, origin); }

  const workspaceId = body.workspace_id;
  const action = body.action;
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId)) return response({ error: "invalid_workspace_id" }, 400, origin);
  if (action !== "create_upload" && action !== "complete_upload" && action !== "create_download" && action !== "list_verified_images") return response({ error: "invalid_action" }, 400, origin);

  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(match[1]);
  if (authError || !authData.user) return response({ error: "unauthorized" }, 401, origin);

  const { data: membership, error: membershipError } = await userClient
    .from("workspace_members").select("role")
    .eq("workspace_id", workspaceId).eq("user_id", authData.user.id).maybeSingle();
  if (membershipError || !membership) return response({ error: "workspace_access_denied" }, 403, origin);
  if (!["workspace_owner", "workspace_admin", "workspace_member"].includes(membership.role)) {
    return response({ error: "media_permission_denied" }, 403, origin);
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  if (action === "list_verified_images") {
    const { data: assets, error: assetsError } = await admin.from("media_assets")
      .select("id").eq("workspace_id", workspaceId).eq("kind", "image").limit(40);
    if (assetsError) return response({ error: "media_list_failed" }, 503, origin);
    const ids = (assets ?? []).map((asset) => asset.id);
    if (!ids.length) return response({ items: [] }, 200, origin);
    const { data: inspections, error: inspectionError } = await admin.from("media_asset_inspections")
      .select("media_id,validation_status").eq("workspace_id", workspaceId).in("media_id", ids);
    if (inspectionError) return response({ error: "media_validation_lookup_failed" }, 503, origin);
    const verified = new Set((inspections ?? [])
      .filter((item) => item.validation_status === "validated").map((item) => item.media_id));
    return response({ items: ids.filter((id) => verified.has(id)).map((id) => ({ id })) }, 200, origin);
  }

  if (action === "create_upload") {
    const bucketOptions = {
      public: false,
      fileSizeLimit: MAX_FILE_BYTES,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/quicktime", "application/pdf"],
    };
    const { data: existingBucket, error: bucketLookupError } = await admin.storage.getBucket(BUCKET);
    if (!existingBucket) {
      const notFound = bucketLookupError?.status === 404 || bucketLookupError?.statusCode === "404";
      if (!notFound) return response({ error: "media_bucket_check_failed" }, 503, origin);
      const { error: createBucketError } = await admin.storage.createBucket(BUCKET, bucketOptions);
      if (createBucketError) {
        const { data: retryBucket } = await admin.storage.getBucket(BUCKET);
        if (!retryBucket) return response({ error: "media_bucket_provision_failed" }, 503, origin);
      }
    }
    const { data: verifiedBucket, error: verifyBucketError } = await admin.storage.getBucket(BUCKET);
    const exactMimes = Array.isArray(verifiedBucket?.allowed_mime_types)
      && [...verifiedBucket.allowed_mime_types].sort().join(",") === [...bucketOptions.allowedMimeTypes].sort().join(",");
    if (verifyBucketError || !verifiedBucket || verifiedBucket.public !== false
      || verifiedBucket.file_size_limit !== MAX_FILE_BYTES || !exactMimes) {
      return response({ error: "media_bucket_configuration_mismatch" }, 409, origin);
    }
    const kind = body.kind;
    const mime = body.content_type;
    if (typeof kind !== "string" || !MIME_BY_KIND[kind] || typeof mime !== "string" || !MIME_BY_KIND[kind].includes(mime)) {
      return response({ error: "unsupported_media_type" }, 415, origin);
    }
    if (typeof body.size_bytes !== "number" || !Number.isSafeInteger(body.size_bytes) || body.size_bytes < 1 || body.size_bytes > MAX_FILE_BYTES) {
      return response({ error: "invalid_file_size" }, 400, origin);
    }
    const mediaId = crypto.randomUUID();
    const objectName = crypto.randomUUID();
    const storageKey = `${workspaceId}/${mediaId}/upload-${objectName}`;
    const { error: insertError } = await userClient.from("media_assets").insert({
      id: mediaId, workspace_id: workspaceId, kind, storage_key: storageKey,
    });
    if (insertError) return response({ error: "media_record_create_failed" }, 403, origin);
    const { error: inspectionError } = await admin.from("media_asset_inspections").insert({ media_id: mediaId, workspace_id: workspaceId, expected_content_type: mime, expected_size_bytes: body.size_bytes, validation_status: "pending" });
    if (inspectionError) { await admin.from("media_assets").delete().eq("id", mediaId).eq("workspace_id", workspaceId); return response({ error: "media_validation_record_create_failed" }, 503, origin); }
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(storageKey, { upsert: false });
    if (error || !data?.signedUrl || !data?.token) {
      await admin.from("media_assets").delete().eq("id", mediaId).eq("workspace_id", workspaceId);
      return response({ error: "upload_url_unavailable" }, 503, origin);
    }
    return response({
      media_id: mediaId, storage_key: storageKey, bucket: BUCKET,
      signed_url: data.signedUrl, token: data.token,
      upload_expires_in_seconds: 7200,
      max_file_size_bytes: MAX_FILE_BYTES, content_type: mime,
    }, 201, origin);
  }

  const mediaId = body.media_id;
  if (typeof mediaId !== "string" || !UUID.test(mediaId)) return response({ error: "invalid_media_id" }, 400, origin);
  const { data: media, error: mediaError } = await userClient.from("media_assets").select("id,workspace_id,kind,storage_key").eq("id", mediaId).eq("workspace_id", workspaceId).maybeSingle();
  if (mediaError || !media || typeof media.storage_key !== "string") return response({ error: "media_not_found" }, 404, origin);
  const expectedPrefix = `${workspaceId}/${mediaId}/`;
  if (!media.storage_key.startsWith(expectedPrefix) || media.storage_key.length > 512) return response({ error: "invalid_media_reference" }, 403, origin);
  const { data: inspection, error: inspectionError } = await admin.from("media_asset_inspections").select("expected_content_type,expected_size_bytes,validation_status").eq("media_id", mediaId).eq("workspace_id", workspaceId).maybeSingle();
  if (inspectionError || !inspection) return response({ error: "media_validation_record_missing" }, 409, origin);
  if (action === "complete_upload") {
    if (inspection.validation_status !== "pending") return response({ error: "media_upload_not_pending" }, 409, origin);
    const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(media.storage_key);
    if (downloadError || !file) return response({ error: "uploaded_media_not_found" }, 404, origin);
    if (file.size < 1 || file.size > MAX_FILE_BYTES || file.size !== inspection.expected_size_bytes) {
      await admin.storage.from(BUCKET).remove([media.storage_key]);
      await admin.from("media_asset_inspections").update({ validation_status: "rejected", failure_reason: "size_mismatch_or_limit" }).eq("media_id", mediaId).eq("workspace_id", workspaceId);
      return response({ error: "uploaded_media_size_invalid" }, 415, origin);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = detectMediaContentType(bytes);
    if (!isMediaContentTypeAllowed(media.kind, detected, inspection.expected_content_type)) {
      await admin.storage.from(BUCKET).remove([media.storage_key]);
      await admin.from("media_asset_inspections").update({ validation_status: "rejected", detected_content_type: detected, actual_size_bytes: file.size, failure_reason: "content_signature_mismatch" }).eq("media_id", mediaId).eq("workspace_id", workspaceId);
      return response({ error: "uploaded_media_content_invalid" }, 415, origin);
    }
    const { data: validatedRow, error: updateError } = await admin.from("media_asset_inspections").update({ validation_status: "validated", detected_content_type: detected, actual_size_bytes: file.size, validated_at: new Date().toISOString(), failure_reason: null }).eq("media_id", mediaId).eq("workspace_id", workspaceId).eq("validation_status", "pending").select("media_id").maybeSingle();
    if (updateError || !validatedRow) return response({ error: "media_validation_update_failed" }, 409, origin);
    return response({ media_id: mediaId, validation_status: "validated", detected_content_type: detected, size_bytes: file.size }, 200, origin);
  }
  if (inspection.validation_status !== "validated") return response({ error: "media_not_validated" }, 409, origin);
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(media.storage_key, 60);
  if (error || !data?.signedUrl) return response({ error: "download_url_unavailable" }, 404, origin);
  return response({ media_id: mediaId, signed_url: data.signedUrl, expires_in_seconds: 60 }, 200, origin);
});
