import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(
  (Deno.env.get("PROMORA_ALLOWED_ORIGINS") ??
    "https://preview-promora-rebuild.promora-preview.pages.dev,http://localhost:5173")
    .split(",").map((value) => value.trim()).filter(Boolean),
);
const headersFor = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://preview-promora-rebuild.promora-preview.pages.dev",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
});

const json = (body: Record<string, unknown>, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: headersFor(origin) });

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response("ok", { headers: headersFor(origin) });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return json({ error: "origin_not_allowed" }, 403, origin);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) return json({ error: "server_not_configured" }, 503, origin);

  let payload: { workspace_id?: string; email?: string; role?: string };
  try { payload = await request.json(); }
  catch { return json({ error: "invalid_json" }, 400, origin); }

  const workspaceId = payload.workspace_id?.trim() ?? "";
  const email = payload.email?.trim().toLowerCase() ?? "";
  const role = payload.role ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
    return json({ error: "invalid_workspace_id" }, 400, origin);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "invalid_email" }, 400, origin);
  }
  if (!["workspace_owner", "workspace_admin", "workspace_member", "workspace_client"].includes(role)) {
    return json({ error: "invalid_workspace_role" }, 400, origin);
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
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
  const redirectTo = Deno.env.get("PROMORA_INVITE_REDIRECT_URL") ??
    "https://preview-promora-rebuild.promora-preview.pages.dev/login";
  const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo,
  });
  if (inviteError || !invited.user) {
    return json({ error: "invite_failed", message: inviteError?.message ?? "No invited user was returned." }, 409, origin);
  }

  // Crucially, the membership insert uses the caller's JWT, not service_role.
  // Database RLS re-checks the same Owner/Admin role hierarchy at write time.
  const { error: membershipError } = await userClient.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: invited.user.id,
    role,
  });
  if (membershipError) {
    return json({ error: "membership_assignment_failed", message: membershipError.message }, 409, origin);
  }

  return json({ ok: true, role, invitation_sent: true }, 200, origin);
});
