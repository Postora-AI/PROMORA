import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  isAllowedOrigin,
  isSafeInviteRedirect,
  resolveAllowedOrigins,
  validateInvitePayload,
} from "../_shared/invite-security.ts";

const allowedOrigins = resolveAllowedOrigins(
  Deno.env.get("PROMORA_ALLOWED_ORIGINS"),
  [
    "https://preview-promora-rebuild.promora-preview.pages.dev",
    "http://localhost:5173",
  ],
);

const headersFor = (origin: string | null) => {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  // Never reflect an untrusted Origin and never substitute a different origin.
  if (origin && isAllowedOrigin(origin, allowedOrigins)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
};

const json = (body: Record<string, unknown>, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: headersFor(origin) });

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
  const bearerMatch = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!bearerMatch) return json({ error: "unauthorized" }, 401, origin);
  const accessToken = bearerMatch[1];

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) return json({ error: "server_not_configured" }, 503, origin);

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > 4096) {
    return json({ error: "payload_too_large" }, 413, origin);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return json({ error: "invalid_json" }, 400, origin);
  }
  if (new TextEncoder().encode(rawBody).byteLength > 4096) {
    return json({ error: "payload_too_large" }, 413, origin);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_json" }, 400, origin);
  }
  const validated = validateInvitePayload(parsed);
  if (!validated.ok) return json({ error: validated.reason }, 400, origin);
  const { workspace_id: workspaceId, email, role } = validated.value;

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Pass the bearer explicitly: this stateless Edge Function client has no
  // persisted browser session for auth.getUser() to discover.
  const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401, origin);

  const { data: actor, error: actorError } = await userClient
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (actorError || !actor) return json({ error: "workspace_access_denied" }, 403, origin);

  const isOwner = actor.role === "workspace_owner";
  const isAdmin = actor.role === "workspace_admin";
  if (!isOwner && !isAdmin) return json({ error: "member_management_denied" }, 403, origin);
  if (isAdmin && !["workspace_member", "workspace_client"].includes(role)) {
    return json({ error: "admins_can_only_invite_members_or_clients" }, 403, origin);
  }

  const adminClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const configuredRedirect = Deno.env.get("PROMORA_INVITE_REDIRECT_URL") ??
    "https://preview-promora-rebuild.promora-preview.pages.dev/login";
  if (!isSafeInviteRedirect(configuredRedirect, allowedOrigins)) {
    return json({ error: "invite_redirect_not_allowed" }, 503, origin);
  }

  const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo: configuredRedirect,
  });
  if (inviteError || !invited.user) {
    // Do not return provider/internal details to the caller.
    return json({ error: "invite_failed" }, 409, origin);
  }

  // Membership writes are performed with the caller JWT so database RLS
  // independently enforces Owner/Admin hierarchy after the email invite.
  const { error: membershipError } = await userClient.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: invited.user.id,
    role,
  });
  if (membershipError) {
    return json({ error: "membership_assignment_failed" }, 409, origin);
  }

  return json({ ok: true, role, invitation_sent: true }, 200, origin);
});
