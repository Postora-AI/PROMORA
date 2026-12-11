const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RATIOS = new Set(["9:16", "16:9"]);
const DURATIONS = new Set([10, 15]);
const RESOLUTIONS = new Set(["240p", "480p", "720p", "1080p"]);
export function resolveVideoOrigins(raw, defaults = []) {
  const origins = new Set();
  for (const value of (raw ?? defaults.join(",")).split(",")) {
    const candidate = value.trim();
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if ((parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
          !parsed.username && !parsed.password && parsed.pathname === "/" && !parsed.search && !parsed.hash) origins.add(parsed.origin);
    } catch { /* fail closed */ }
  }
  return origins;
}
export function isAllowedVideoOrigin(origin, allowed) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && (allowed.has(origin) || parsed.hostname === "promora-preview.jawadazimkhan.workers.dev" ||
      (parsed.protocol === "https:" && /^[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(parsed.hostname)));
  } catch { return false; }
}
export function validateVideoPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, reason: "invalid_payload" };
  const body = payload;
  if (Object.keys(body).some(key => !["workspace_id", "request_id", "prompt", "aspect_ratio", "duration_seconds", "resolution"].includes(key))) return { ok: false, reason: "invalid_payload" };
  if (typeof body.workspace_id !== "string" || !UUID_RE.test(body.workspace_id.trim())) return { ok: false, reason: "invalid_workspace_id" };
  if (typeof body.request_id !== "string" || !UUID_RE.test(body.request_id.trim())) return { ok: false, reason: "invalid_request_id" };
  if (typeof body.prompt !== "string" || body.prompt.trim().length < 8 || body.prompt.trim().length > 4000) return { ok: false, reason: "invalid_prompt" };
  const ratio = typeof body.aspect_ratio === "string" ? body.aspect_ratio.trim() : "9:16";
  if (!RATIOS.has(ratio)) return { ok: false, reason: "invalid_aspect_ratio" };
  const duration = body.duration_seconds === undefined ? 15 : body.duration_seconds;
  if (!DURATIONS.has(duration)) return { ok: false, reason: "invalid_duration" };
  const resolution = typeof body.resolution === "string" ? body.resolution.trim() : "720p";
  if (!RESOLUTIONS.has(resolution)) return { ok: false, reason: "invalid_resolution" };
  return { ok: true, value: { workspace_id: body.workspace_id.trim(), request_id: body.request_id.trim(), prompt: body.prompt.trim(), aspect_ratio: ratio, duration_seconds: duration, resolution } };
}
export function isValidMp4Bytes(bytes) {
  return bytes instanceof Uint8Array && bytes.length >= 1024 &&
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp";
}

export function isNativeVideoResolution(resolution) {
  return resolution === "720p" || resolution === "1080p";
}
