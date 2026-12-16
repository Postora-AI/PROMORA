import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkWorkspaceFeatureEntitlement, recoverStaleAiGenerationRequests, resolveAiCreditBalanceAfter } from "../_shared/workspace-feature-entitlement.mjs";
import { isAllowedImageOrigin, isValidImageBytes, resolveImageOrigins, validateImagePayload } from "./ai-image-security.mjs";
import { ensurePrivateWorkspaceMediaBucket } from "../_shared/workspace-media-bucket.mjs";
import { canUseWorkspaceAi } from "../_shared/workspace-role.mjs";

const allowedOrigins = resolveImageOrigins(Deno.env.get("PROMORA_ALLOWED_ORIGINS"), [
  "https://promora-preview.pages.dev", "https://promora-preview.jawadazimkhan.workers.dev", "http://localhost:5173",
]);
const headersFor = (origin: string | null) => {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store", "Vary": "Origin", "Content-Type": "application/json",
  };
  if (origin && isAllowedImageOrigin(origin, allowedOrigins)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
};
const json = (body: Record<string, unknown>, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: headersFor(origin) });
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
};

// Fail closed until a provider with genuinely unlimited, quota-free usage is verified.
const QUOTA_FREE_PROVIDER_VERIFIED = false;

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (origin && !isAllowedImageOrigin(origin, allowedOrigins)) return json({ error: "origin_not_allowed" }, 403, null);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headersFor(origin) });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
  if (!QUOTA_FREE_PROVIDER_VERIFIED) return json({ error: "no_quota_free_provider_verified" }, 503, origin);
  if (Deno.env.get("PROMORA_AI_GENERATION_ENABLED") !== "true" || Deno.env.get("PROMORA_AI_IMAGE_GENERATION_ENABLED") !== "true") return json({ error: "ai_image_generation_disabled" }, 503, origin);
  const bearer = request.headers.get("Authorization")?.match(/^Bearer\s+([^\s]+)$/i);
  if (!bearer) return json({ error: "unauthorized" }, 401, origin);
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > 16384) return json({ error: "payload_too_large" }, 413, origin);
  let raw: string;
  try { raw = await request.text(); } catch { return json({ error: "invalid_json" }, 400, origin); }
  if (new TextEncoder().encode(raw).byteLength > 16384) return json({ error: "payload_too_large" }, 413, origin);
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400, origin); }
  const validated = validateImagePayload(payload);
  if (!validated.ok) return json({ error: validated.reason }, 400, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!url || !anon || !serviceKey || !apiKey) return json({ error: "image_provider_not_configured" }, 503, origin);

  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${bearer[1]}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(bearer[1]);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401, origin);
  const { workspace_id: workspaceId, request_id: requestId, prompt, aspect_ratio: aspectRatio, source_media_id: sourceMediaId } = validated.value;
  const { data: membership, error: membershipError } = await userClient.from("workspace_members")
    .select("role").eq("workspace_id", workspaceId).eq("user_id", authData.user.id).maybeSingle();
  if (membershipError || !membership) return json({ error: "workspace_access_denied" }, 403, origin);
  if (!canUseWorkspaceAi(membership.role)) {
    return json({ error: "workspace_ai_permission_denied" }, 403, origin);
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const entitlement = await checkWorkspaceFeatureEntitlement(admin, workspaceId, "ai_image", authData.user.id);
  if (!entitlement.ok) return json({ error: "feature_entitlement_check_failed" }, 503, origin);
  if (!entitlement.enabled) return json({ error: "feature_not_enabled" }, 403, origin);
  const mediaBucketReady = await ensurePrivateWorkspaceMediaBucket(admin.storage);
  if (!mediaBucketReady) return json({ error: "media_storage_unavailable" }, 503, origin);
  const recovery = await recoverStaleAiGenerationRequests(admin, workspaceId);
  if (!recovery.ok) return json({ error: "stale_request_recovery_unavailable" }, 503, origin);
  let referencePart: Record<string, unknown> | null = null;
  if (sourceMediaId) {
    const { data: source, error: sourceError } = await admin.from("media_assets").select("id,workspace_id,kind,storage_key").eq("id", sourceMediaId).eq("workspace_id", workspaceId).eq("kind", "image").maybeSingle();
    if (sourceError || !source?.storage_key) return json({ error: "source_image_not_found" }, 404, origin);
    const { data: sourceInspection, error: sourceInspectionError } = await admin.from("media_asset_inspections")
      .select("validation_status").eq("media_id", sourceMediaId).eq("workspace_id", workspaceId).maybeSingle();
    if (sourceInspectionError || sourceInspection?.validation_status !== "validated") {
      return json({ error: "source_image_not_validated" }, 409, origin);
    }
    const { data: sourceFile, error: sourceFileError } = await admin.storage.from("workspace-media").download(source.storage_key);
    if (sourceFileError || !sourceFile) return json({ error: "source_image_unavailable" }, 404, origin);
    const sourceBytes = new Uint8Array(await sourceFile.arrayBuffer());
    if (sourceBytes.length < 128 || sourceBytes.length > 6_000_000) return json({ error: "source_image_invalid" }, 400, origin);
    const sourceMime = sourceFile.type;
    if (!["image/png", "image/jpeg", "image/webp"].includes(sourceMime) || !isValidImageBytes(sourceBytes, sourceMime)) return json({ error: "source_image_invalid" }, 400, origin);
    let binary = ""; for (const byte of sourceBytes) binary += String.fromCharCode(byte);
    referencePart = { inlineData: { mimeType: sourceMime, data: btoa(binary) } };
  }
  const promptHash = await sha256(`${sourceMediaId ?? "new"}:${prompt}:${aspectRatio}`);
  const { error: claimError } = await admin.from("ai_generation_requests").insert({
    workspace_id: workspaceId, request_id: requestId, actor_id: authData.user.id,
    prompt_hash: promptHash, status: "pending",
  });
  if (claimError) {
    if (claimError.code === "23505") {
      const { error: recoveryError } = await admin.rpc("recover_stale_ai_generation_request", {
        p_workspace_id: workspaceId, p_request_id: requestId,
      });
      if (recoveryError) return json({ error: "request_recovery_unavailable" }, 503, origin);
      const { data: previous, error } = await admin.from("ai_generation_requests")
        .select("actor_id,prompt_hash,status").eq("workspace_id", workspaceId).eq("request_id", requestId).maybeSingle();
      if (error || !previous || previous.actor_id !== authData.user.id || previous.prompt_hash !== promptHash) {
        return json({ error: "idempotency_key_conflict" }, 409, origin);
      }
      return json({ error: previous.status === "succeeded" ? "image_already_generated_use_new_request_id" : previous.status === "pending" ? "request_in_progress" : "request_failed_use_new_id" }, 409, origin);
    }
    return json({ error: "request_claim_failed" }, 503, origin);
  }

  const { data: debitData, error: debitError } = await userClient.rpc("consume_workspace_ai_credits", {
    p_workspace_id: workspaceId, p_amount: 20, p_request_id: requestId, p_reason: "ai_image_generation",
  });
  const debit = Array.isArray(debitData) ? debitData[0] : debitData;
  if (debitError || !debit?.transaction_id) {
    await admin.from("ai_generation_requests").update({ status: "failed", error_code: "credit_debit_failed", updated_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId).eq("request_id", requestId);
    const insufficient = debitError?.message?.includes("insufficient_ai_credits");
    return json({ error: insufficient ? "insufficient_credits" : "credit_debit_failed" }, insufficient ? 402 : 403, origin);
  }

  const { data: linkedRequest, error: linkError } = await admin.from("ai_generation_requests")
    .update({ credit_transaction_id: debit.transaction_id, updated_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId).eq("request_id", requestId)
    .select("request_id").maybeSingle();
  if (linkError || !linkedRequest) {
    const refund = await admin.rpc("refund_workspace_ai_credits", {
      p_debit_transaction_id: debit.transaction_id, p_reason: "ai_image_debit_tracking_failure",
    });
    if (refund.error) return json({ error: "credit_refund_pending" }, 503, origin);
    await admin.from("ai_generation_requests").update({
      status: "failed", error_code: "debit_tracking_failed_refunded", updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("request_id", requestId);
    return json({ error: "credit_debit_tracking_failed_refunded" }, 503, origin);
  }

  const model =    return json({ error: "credit_debit_tracking_failed_refunded" }, 503, origin);
  }

  const balanceResult = await resolveAiCreditBalanceAfter(admin, entitlement, debit, 20);
  if (!balanceResult.ok) {
    const refund = await admin.rpc("refund_workspace_ai_credits", {
      p_debit_transaction_id: debit.transaction_id, p_reason: "ai_image_balance_reconciliation_failure",
    });
    if (refund.error) return json({ error: "credit_balance_reconciliation_refund_pending" }, 503, origin);
    await admin.from("ai_generation_requests").update({
      status: "failed", error_code: "credit_balance_reconciliation_failed_refunded", updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("request_id", requestId);
    return json({ error: "credit_balance_reconciliation_failed_refunded" }, 503, origin);
  }

  const model = Deno.env.get("GEMINI_IMAGE_MODEL") || "gemini-3.1-flash-image";
  let uploadedStorageKey: string | null = null;
  let generatedMediaId: string | null = null;
  try {
    const provider = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [
          ...(referencePart ? [referencePart] : []),
          { text: `${referencePart ? "Edit the supplied source image according to this instruction. Preserve the core subject and identity unless the instruction explicitly requests a change. " : "Create one polished, original marketing image for this brand brief. "}Do not add logos, watermarks, text, prices, discounts or factual claims unless explicitly present in the prompt.\\n\\n${prompt}` },
        ] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio, imageSize: "1K" } },
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (!provider.ok) throw new Error("provider_request_failed");
    const data = await provider.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const imagePart = Array.isArray(parts) ? parts.find((part: Record<string, unknown>) => part.inlineData && typeof (part.inlineData as Record<string, unknown>).data === "string") : null;
    const imageData = imagePart?.inlineData?.data;
    const mimeType = imagePart?.inlineData?.mimeType;
    if (typeof imageData !== "string" || imageData.length > 8_000_000 || !["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
      throw new Error("provider_image_invalid");
    }
    const binary = atob(imageData);
    const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
    if (bytes.length < 128 || bytes.length > 6_000_000 || !isValidImageBytes(bytes, mimeType)) throw new Error("provider_image_signature_invalid");
    const extension = mimeType === "image/png" ? "png" : mimeType === "image/jpeg" ? "jpg" : "webp";
    const mediaId = crypto.randomUUID();
    const storageKey = `${workspaceId}/${mediaId}/generated-${requestId}.${extension}`;
    const { error: uploadError } = await admin.storage.from("workspace-media").upload(storageKey, bytes, {
      contentType: mimeType, cacheControl: "3600", upsert: false,
    });
    if (uploadError) throw new Error("media_storage_upload_failed");
    uploadedStorageKey = storageKey;
    generatedMediaId = mediaId;
    const { error: mediaError } = await admin.from("media_assets").insert({
      id: mediaId, workspace_id: workspaceId, kind: "image", storage_key: storageKey, prompt,
    });
    if (mediaError) throw new Error("media_asset_record_failed");
    const now = new Date().toISOString();
    const { error: inspectionError } = await admin.from("media_asset_inspections").insert({
      media_id: mediaId, workspace_id: workspaceId, expected_content_type: mimeType,
      expected_size_bytes: bytes.length, validation_status: "validated",
      detected_content_type: mimeType, actual_size_bytes: bytes.length, validated_at: now,
    });
    if (inspectionError) throw new Error("media_inspection_record_failed");
    const metadata = { kind: "image", model, mime_type: mimeType, size_bytes: bytes.length, aspect_ratio: aspectRatio,
      media_id: mediaId, storage_bucket: "workspace-media", storage_key: storageKey };
    const { error: saveError } = await admin.from("ai_generation_requests").update({
      status: "succeeded", result: metadata, credit_transaction_id: debit.transaction_id, error_code: null,
      updated_at: now,
    }).eq("workspace_id", workspaceId).eq("request_id", requestId);
    if (saveError) throw new Error("result_save_failed");
    const { data: signed, error: signedError } = await admin.storage.from("workspace-media").createSignedUrl(storageKey, 3600);
    if (signedError || !signed?.signedUrl) throw new Error("media_signed_url_failed");
    return json({ image_data: imageData, mime_type: mimeType, model, request_id: requestId,
      credits_balance: balanceResult.balance, size_bytes: bytes.length, aspect_ratio: aspectRatio,
      media_id: mediaId, storage_key: storageKey, signed_url: signed.signedUrl, persistence: "supabase_storage" }, 200, origin);
  } catch {
    if (uploadedStorageKey) await admin.storage.from("workspace-media").remove([uploadedStorageKey]);
    if (generatedMediaId) {
      await admin.from("media_asset_inspections").delete().eq("media_id", generatedMediaId).eq("workspace_id", workspaceId);
      await admin.from("media_assets").delete().eq("id", generatedMediaId).eq("workspace_id", workspaceId);
    }
    const refund = await admin.rpc("refund_workspace_ai_credits", {
      p_debit_transaction_id: debit.transaction_id, p_reason: "ai_image_generation_failure",
    });
    await admin.from("ai_generation_requests").update({
      status: "failed", credit_transaction_id: debit.transaction_id,
      error_code: refund.error ? "generation_failure_refund_pending" : "generation_failure_refunded",
      updated_at: new Date().toISOString(),
    }).eq("workspace_id", workspaceId).eq("request_id", requestId);
    return json({ error: refund.error ? "generation_failed_refund_pending" : "generation_failed_credit_refunded" }, 502, origin);
  }
});
