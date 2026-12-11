# PROMORA — Backend & API Documentation

> **There is no backend.** This document records exactly what API surface exists in the
> codebase today (one hand-rolled Supabase Auth helper), what the frontend *pretends* to call
> through demo state, and what must be built server-side. Nothing here is production-ready.

## 1. Current state summary

| Component | Status |
|---|---|
| API server (Node/Worker/Express/Hono…) | NOT IMPLEMENTED — no server code in repo |
| Supabase Edge Functions | NOT IMPLEMENTED — no `supabase/functions/` directory |
| Cloudflare Workers | NOT IMPLEMENTED — no `wrangler.toml`, no worker code |
| Cron/scheduled jobs | NOT IMPLEMENTED |
| REST data layer (PostgREST client calls) | NOT IMPLEMENTED — zero `fetch` calls to `/rest/v1/` |
| Auth client | PARTIALLY IMPLEMENTED — `src/lib/supabase.ts` raw-fetch helper (see below) |
| Database | SQL migration file only, never applied (BLOCKED — no Supabase project configured) |

Verified by grep: the string `fetch(` appears **exactly once** in `src/` — in `supabase.ts:12`.
There are no `axios`/`XMLHttpRequest` calls, no Graph API calls, no AI provider calls, no payment calls.

## 2. The only real API code: `src/lib/supabase.ts`

```ts
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabaseConfigured = Boolean(url && anon);

export async function supabaseAuth(path: string, body: Record<string, unknown>, method = 'POST') {
  if (!supabaseConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
  const res = await fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: { apikey: anon as string, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.msg || data?.error_description || data?.message || `Request failed (${res.status})`);
  return data;
}
```

### Endpoints actually invoked (from `src/pages/Auth.tsx`)

| Call site | Endpoint | Payload | Notes |
|---|---|---|---|
| `Login` (line 107) | `POST /auth/v1/token?grant_type=password` | `{email, password}` | Response tokens discarded |
| `Signup` (line 135) | `POST /auth/v1/signup` | `{email, password, data:{full_name}}` | Token checked then discarded (line 136) |
| `ForgotPassword` (line 163) | `POST /auth/v1/recover` | `{email}` | Correct shape |
| `ResetPassword` (line 184) | `PUT /auth/v1/user` | `{password}` | ❌ Missing `Authorization: Bearer <recovery JWT>` — will 401 against a real project |
| Google (line 81) | `GET /auth/v1/authorize?provider=google&redirect_to=…` | browser redirect | ❌ No callback/code-exchange handling anywhere |

### Defects in this layer

1. No `Authorization` header support — authenticated endpoints (user update, logout, all `/rest/v1/`) cannot be called. (Severity Medium — functional.)
2. No session storage/refresh — see AUTHENTICATION_SECURITY_AUDIT.md §5.
3. No `@supabase/supabase-js` dependency — PKCE, `onAuthStateChange`, auto-refresh must be hand-built or the dependency added (recommended).
4. Error surfacing is adequate (server message propagated to UI).

## 3. Supabase project configuration

- **No `supabase/config.toml`** exists; project settings (auth providers, email templates, redirect allow-list, API exposure) are entirely external and undocumented in-repo beyond `.env.example` placeholders.
- Client init is env-gated (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`); both are empty in `.env.example`, so the shipped build runs in demo mode. No real values exist in the repo (secret scan: clean).
- Database access pattern today: **none**. All screens read/write `localStorage` via `src/lib/store.tsx` (keys `promora:posts|tasks|notifs|brand|media|activity|theme`, lines 57–59, 105). There are no PostgREST queries, no Realtime subscriptions, no RPC calls.
- Server-side authorization: only the (flawed) RLS policies in the migration — see DATABASE_SCHEMA_AND_RLS.md. No Edge Functions enforce anything.
- Secret management: no secrets in repo; `.env.example` correctly separates publishable `VITE_*` values from server-only placeholders (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `META_APP_SECRET`, `PAYMENT_GATEWAY_SECRET` — all commented, all unused by any code).

## 4. What the UI simulates (demo layer — not an API)

`src/lib/store.tsx` provides in-browser state seeded with sample posts/tasks/notifications
(lines 21–55) and template generators `generateCaption` (line 122) / `hashtagsFor` (line 129).
Every "save/schedule/publish/approve" action mutates this local state and shows a toast.
Exports that are real: CSV download (Analytics), video-script `.txt` download (Video Studio),
clipboard copy (SEO). Everything network-shaped is simulated. This is clearly labelled
"Demo data" in the UI — honest, but it is **not** an API.

## 5. Backend that must be built (target architecture — NOT present today)

| Needed component | Purpose | Status |
|---|---|---|
| Supabase project + apply migration (after fixing V-01…V-05) | Auth, Postgres, RLS | BLOCKED — no project/credentials |
| `@supabase/supabase-js` client + session management + route guards | Real login/session/refresh/logout | NOT IMPLEMENTED |
| Edge Functions or Workers: Meta OAuth callback + token exchange/encryption/refresh | Social connections | NOT IMPLEMENTED |
| Publishing worker + Cron Trigger | Scheduled/autonomous publishing from `publishing_jobs` | NOT IMPLEMENTED |
| AI proxy endpoints (Gemini/image/video) with server keys | Agent + studios | NOT IMPLEMENTED |
| Payment webhook handler (signature-verified) | Subscription activation | NOT IMPLEMENTED |
| Webhook receiver for Meta (publish status, token revocation) | Integration health | NOT IMPLEMENTED |
| RLS regression test suite | Policy verification | NOT IMPLEMENTED |

## 6. API documentation (as-is)

The only documented, callable API surface in this codebase is the five Supabase Auth calls in §2.
There is no OpenAPI spec, no route table for a custom server, and no request/response contracts
beyond those calls. Any consumer integrating with PROMORA today can only use the static SPA in demo mode.
