const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = new Set(["workspace_owner", "workspace_admin", "workspace_member", "workspace_client"]);

export function resolveAllowedOrigins(raw: string | null | undefined, defaults: string[] = []): Set<string> {
  const values = (raw ?? defaults.join(",")).split(",");
  const origins = new Set<string>();
  for (const value of values) {
    const candidate = value.trim();
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") continue;
      if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) continue;
      origins.add(parsed.origin);
    } catch {
      // Invalid origin configuration is ignored rather than widened.
    }
  }
  return origins;
}

export function isAllowedOrigin(origin: string | null, allowed: Set<string>): boolean {
  if (!origin) return true; // non-browser callers do not participate in CORS
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) return false;
    if (allowed.has(parsed.origin)) return true;
    return parsed.protocol === "https:" &&
      /^[a-z0-9-]+\\.promora-preview\\.pages\\.dev$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

export type InvitePayload =
  | { ok: true; value: { workspace_id: string; email: string; role: string } }
  | { ok: false; reason: "invalid_payload" | "invalid_workspace_id" | "invalid_email" | "invalid_workspace_role" };

export function validateInvitePayload(payload: unknown): InvitePayload {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, reason: "invalid_payload" };
  const body = payload as Record<string, unknown>;
  if (Object.keys(body).some((key) => !["workspace_id", "email", "role"].includes(key))) {
    return { ok: false, reason: "invalid_payload" };
  }
  if (typeof body.workspace_id !== "string" || !UUID_RE.test(body.workspace_id.trim())) {
    return { ok: false, reason: "invalid_workspace_id" };
  }
  if (typeof body.email !== "string") return { ok: false, reason: "invalid_email" };
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return { ok: false, reason: "invalid_email" };
  if (typeof body.role !== "string" || !ALLOWED_ROLES.has(body.role)) return { ok: false, reason: "invalid_workspace_role" };
  return { ok: true, value: { workspace_id: body.workspace_id.trim(), email, role: body.role } };
}

export function isSafeInviteRedirect(value: string, allowed: Set<string>): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && isAllowedOrigin(parsed.origin, allowed) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
