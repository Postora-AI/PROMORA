const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function resolveAllowedOrigins(raw, defaults = []) {
  const values = (raw ?? defaults.join(",")).split(",");
  const origins = new Set();
  for (const value of values) {
    const candidate = value.trim();
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") continue;
      if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) continue;
      origins.add(parsed.origin);
    } catch {
      // Invalid configuration is ignored rather than widening the allowlist.
    }
  }
  return origins;
}

export function isAllowedOrigin(origin, allowed) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) return false;
    if (allowed.has(parsed.origin)) return true;
    // Cloudflare Pages creates immutable hash-based deployment hostnames.
    // Trust only single-label HTTPS subdomains of this exact Pages project.
    return parsed.protocol === "https:" &&
      /^[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function validateGeneratePayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reason: "invalid_payload" };
  }
  const body = payload;
  if (Object.keys(body).some((key) => !["workspace_id", "request_id", "prompt", "privacy_acknowledged"].includes(key))) {
    return { ok: false, reason: "invalid_payload" };
  }
  if (body.privacy_acknowledged !== true) return { ok: false, reason: "privacy_acknowledgement_required" };
  if (typeof body.workspace_id !== "string" || !UUID_RE.test(body.workspace_id.trim())) {
    return { ok: false, reason: "invalid_workspace_id" };
  }
  if (typeof body.request_id !== "string" || !UUID_RE.test(body.request_id.trim())) {
    return { ok: false, reason: "invalid_request_id" };
  }
  if (typeof body.prompt !== "string") return { ok: false, reason: "invalid_prompt" };
  const prompt = body.prompt.trim();
  if (prompt.length < 8 || prompt.length > 6000) return { ok: false, reason: "invalid_prompt" };
  return { ok: true, value: { workspace_id: body.workspace_id.trim(), request_id: body.request_id.trim(), prompt, privacy_acknowledged: true } };
}

export function extractInteractionText(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.steps)) return "";
  return payload.steps
    .filter((step) => step && step.type === "model_output" && Array.isArray(step.content))
    .flatMap((step) => step.content)
    .filter((part) => part && part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();
}
