const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RATIOS = new Set(["1:1", "3:4", "4:3", "16:9", "9:16"]);

export function resolveImageOrigins(raw, defaults = []) {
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
    } catch { /* fail closed */ }
  }
  return origins;
}

export function isAllowedImageOrigin(origin, allowed) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && (allowed.has(origin) ||
      (parsed.protocol === "https:" && /^[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(parsed.hostname)));
  } catch { return false; }
}

export function validateImagePayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, reason: "invalid_payload" };
  const body = payload;
  if (Object.keys(body).some((key) => !["workspace_id", "request_id", "prompt", "aspect_ratio", "privacy_acknowledged"].includes(key))) {
    return { ok: false, reason: "invalid_payload" };
  }
  if (body.privacy_acknowledged !== true) return { ok: false, reason: "privacy_acknowledgement_required" };
  if (typeof body.workspace_id !== "string" || !UUID_RE.test(body.workspace_id.trim())) return { ok: false, reason: "invalid_workspace_id" };
  if (typeof body.request_id !== "string" || !UUID_RE.test(body.request_id.trim())) return { ok: false, reason: "invalid_request_id" };
  if (typeof body.prompt !== "string" || body.prompt.trim().length < 8 || body.prompt.trim().length > 4000) return { ok: false, reason: "invalid_prompt" };
  const ratio = typeof body.aspect_ratio === "string" ? body.aspect_ratio.trim() : "1:1";
  if (!RATIOS.has(ratio)) return { ok: false, reason: "invalid_aspect_ratio" };
  return { ok: true, value: { workspace_id: body.workspace_id.trim(), request_id: body.request_id.trim(), prompt: body.prompt.trim(), aspect_ratio: ratio, privacy_acknowledged: true } };
}

export function isValidImageBytes(bytes, mimeType) {
  if (!(bytes instanceof Uint8Array)) return false;
  if (mimeType === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}
