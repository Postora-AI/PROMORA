import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  extractInteractionText,
  isAllowedOrigin,
  resolveAllowedOrigins,
  validateGeneratePayload,
} from "./ai-generate-security.mjs";

const allowedOrigins = resolveAllowedOrigins(Deno.env.get("PROMORA_ALLOWED_ORIGINS"), [
  "https://promora-preview.pages.dev",
  "http://localhost:5173",
]);

const headersFor = (origin: string | null) => {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  if (origin && isAllowedOrigin(origin, allowedOrigins)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
};

const json = (body: Record<string, unknown>, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: headersFor(origin) });

const sha256 = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const updateRequest = async (
  adminClient: ReturnType<typeof createClient>,
  workspaceId: string,
  requestId: string,
  values: Record<string, unknown>,
) => adminClient
  .from("ai_generation_requests")
  .update({ ...values, updated_at: new Date().toISOString() })
  .eq("workspace_id", workspaceId)
  .eq("request_id", requestId);

const refundDebit = async (
  adminClient: ReturnType<typeof createClient>,
  debitTransactionId: string,
) => adminClient.rpc("refund_workspace_ai_credits", {
  p_debit_transaction_id: debitTransactionId,
  p_reason: "ai_generation_provider_failure",
});

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, allowedOrigins)) {
    return json({ error: "origin_not_allowed" }, 403, null);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: headersFor(origin) });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);

  const authorization = request.headers.get("Authorization") ?? "";
  const bearer = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!bearer) return json({ error: "unauthorized" }, 401, origin);

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > 32768) {
    return json({ error: "payload_too_large" }, 413, origin);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return json({ error: "invalid_json" }, 400, origin);
  }
  if (new TextEncoder().encode(rawBody).byteLength > 32768) {
    return json({ error: "payload_too_large" }, 413, origin);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_json" }, 400, origin);
  }
  const validated = validateGeneratePayload(parsed);
  if (!validated.ok) return json({ error: validated.reason }, 400, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !geminiApiKey) {
    return json({ error: "ai_provider_not_configured" }, 503, origin);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${bearer[1]}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(bearer[1]);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401, origin);

  const { workspace_id: workspaceId, request_id: requestId, prompt } = validated.value;
  const { data: membership, error: membershipError } = await userClient
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (membershipError || !membership) return json({ error: "workspace_access_denied" }, 403, origin);
  if (!["workspace_owner", "workspace_admin", "workspace_member"].includes(membership.role)) {
    return json({ error: "workspace_ai_permission_denied" }, 403, origin);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [{ data: userEntitlement, error: userEntitlementError }, { data: workspaceEntitlement, error: workspaceEntitlementError }] = await Promise.all([
    adminClient.from("user_entitlements").select("feature_overrides").eq("user_id", authData.user.id).maybeSingle(),
    adminClient.from("workspace_entitlements").select("feature_overrides").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (userEntitlementError || workspaceEntitlementError) return json({ error: "feature_entitlement_check_failed" }, 503, origin);
  const userFeature = userEntitlement?.feature_overrides?.ai_content;
  const workspaceFeature = workspaceEntitlement?.feature_overrides?.ai_content;
  if (userFeature === false || (userFeature !== true && workspaceFeature === false)) return json({ error: "feature_not_enabled" }, 403, origin);
  if (userFeature !== true && workspaceFeature !== true && userFeature !== false && workspaceFeature !== false) {
    // No explicit override: subscription plan defaults remain authoritative.
  }
  const promptHash = await sha256(prompt);

  // Claim an idempotency key before spending credits or calling the model.
  const { error: claimError } = await adminClient.from("ai_generation_requests").insert({
    workspace_id: workspaceId,
    request_id: requestId,
    actor_id: authData.user.id,
    prompt_hash: promptHash,
    status: "pending",
  });

  if (claimError) {
    if (claimError.code === "23505") {
      // A prior Edge invocation may have been terminated after claiming the
      // request or debiting credits. Recover only after the DB-enforced
      // five-minute stale window; the RPC refunds any matching debit atomically.
      const { error: recoveryError } = await adminClient.rpc("recover_stale_ai_generation_request", {
        p_workspace_id: workspaceId,
        p_request_id: requestId,
      });
      if (recoveryError) return json({ error: "request_recovery_unavailable" }, 503, origin);

      const { data: previous, error: previousError } = await adminClient
        .from("ai_generation_requests")
        .select("actor_id,prompt_hash,status,result")
        .eq("workspace_id", workspaceId)
        .eq("request_id", requestId)
        .maybeSingle();
      if (previousError || !previous || previous.actor_id !== authData.user.id || previous.prompt_hash !== promptHash) {
        return json({ error: "idempotency_key_conflict" }, 409, origin);
      }
      if (previous.status === "succeeded" && previous.result) {
        return json({ ...previous.result, replayed: true }, 200, origin);
      }
      return json({ error: previous.status === "pending" ? "request_in_progress" : "request_failed_use_new_id" }, 409, origin);
    }
    return json({ error: "request_claim_failed" }, 503, origin);
  }

  const { data: debitData, error: debitError } = await userClient.rpc("consume_workspace_ai_credits", {
    p_workspace_id: workspaceId,
    p_amount: 5,
    p_request_id: requestId,
    p_reason: "ai_text_generation",
  });
  const debit = Array.isArray(debitData) ? debitData[0] : debitData;

  if (debitError || !debit?.transaction_id) {
    await updateRequest(adminClient, workspaceId, requestId, {
      status: "failed",
      error_code: debitError?.message?.includes("insufficient_ai_credits") ? "insufficient_credits" : "credit_debit_failed",
    });
    const insufficient = debitError?.message?.includes("insufficient_ai_credits");
    return json({ error: insufficient ? "insufficient_credits" : "credit_debit_failed" }, insufficient ? 402 : 403, origin);
  }

  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash";
  let generatedText = "";
  let providerUsage: unknown = null;

  try {
    const providerResponse = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiApiKey,
      },
      body: JSON.stringify({
        model,
        store: false,
        generation_config: { max_output_tokens: 1200, thinking_level: 'low' },
        input: `You are PROMORA, a professional social media content strategist. Produce useful, brand-safe, original marketing copy. Follow the user's request, avoid fabricated claims, and clearly mark any details that need confirmation.\n\nUser request:\n${prompt}`,
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!providerResponse.ok) throw new Error("provider_request_failed");
    const providerData = await providerResponse.json();
    if (providerData.status !== "completed") throw new Error("provider_incomplete");
    generatedText = extractInteractionText(providerData);
    providerUsage = providerData.usage ?? null;
    if (!generatedText) throw new Error("provider_empty_output");
  } catch {
    const refund = await refundDebit(adminClient, debit.transaction_id);
    await updateRequest(adminClient, workspaceId, requestId, {
      status: "failed",
      credit_transaction_id: debit.transaction_id,
      error_code: refund.error ? "provider_failure_refund_pending" : "provider_failure_refunded",
    });
    return json({ error: refund.error ? "generation_failed_refund_pending" : "generation_failed_credit_refunded" }, 502, origin);
  }

  const result = {
    text: generatedText,
    model,
    request_id: requestId,
    credits_balance: debit.balance_after,
    usage: providerUsage,
  };
  const { error: saveError } = await updateRequest(adminClient, workspaceId, requestId, {
    status: "succeeded",
    result,
    credit_transaction_id: debit.transaction_id,
    error_code: null,
  });

  if (saveError) {
    const refund = await refundDebit(adminClient, debit.transaction_id);
    await updateRequest(adminClient, workspaceId, requestId, {
      status: "failed",
      credit_transaction_id: debit.transaction_id,
      error_code: refund.error ? "result_save_refund_pending" : "result_save_failed_refunded",
    });
    return json({ error: refund.error ? "result_save_failed_refund_pending" : "result_save_failed_credit_refunded" }, 503, origin);
  }

  return json(result, 200, origin);
});
