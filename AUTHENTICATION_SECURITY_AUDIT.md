# PROMORA — Authentication & Session Security Audit

> Scope: `src/lib/supabase.ts`, `src/pages/Auth.tsx`, `src/components/layouts.tsx` (guards),
> `src/App.tsx` (routing), `src/lib/store.tsx` (demo persistence).
> **Headline finding: there is no working session at all.** Auth calls can succeed against a
> configured Supabase project, but the returned tokens are discarded, never stored, never sent
> with subsequent requests, and never refreshed or revoked. All "protected" UI is reachable
> without any credentials. In demo mode (the only mode ever exercised) everything is local data.

Status legend: VERIFIED / PARTIALLY IMPLEMENTED / NOT IMPLEMENTED / BLOCKED.

## 1. Supabase client implementation — PARTIALLY IMPLEMENTED

`src/lib/supabase.ts` (30 lines) does **not** use `@supabase/supabase-js`. It hand-rolls REST calls:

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
  ...
}
```

Findings:
- The **only `fetch` call in the entire codebase** is this one (verified by grep). No data-layer, Graph API, AI, or payment requests exist.
- Headers contain only the publishable anon key — **no `Authorization: Bearer` header is ever sent**, so no request is ever authenticated as a user. RLS would evaluate every request as anonymous.
- No `supabase-js` ⇒ no built-in session persistence, token refresh, `onAuthStateChange`, or PKCE handling. All of that would have to be hand-built; none of it is.
- Env gating is honest: without `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` every auth action throws `BACKEND_NOT_CONFIGURED` and the UI shows a "backend not configured" notice with a demo-workspace link. No fake success. (VERIFIED good practice.)

## 2. Email/password login — PARTIALLY IMPLEMENTED (broken session)

`src/pages/Auth.tsx:100` `Login()` → line 107:
```ts
a.run(async () => { await supabaseAuth('token?grant_type=password', { email, password: pw }); }, 'Welcome back to PROMORA.', '/app');
```
The response (containing `access_token`/`refresh_token`) is **awaited and discarded**. The user is navigated to `/app`, but no token is stored anywhere, so the app has no authenticated session afterward. Validation (email format, password ≥ 6 chars), loading and error states exist and work. VERIFIED: form logic. NOT IMPLEMENTED: session establishment.

## 3. Registration — PARTIALLY IMPLEMENTED (broken session)

`Signup()` (line 125) → line 135: `supabaseAuth('signup', { email, password: pw, data: { full_name: name } })`.
Line 136: `if (data?.access_token) window.location.href = '/app';` — again the token is checked for presence, then thrown away; full reload to `/app` with no session. If email confirmation is enabled (no token returned), a "check your inbox" notice is shown — reasonable. No `profiles` row is created by the client or a trigger (see V-01/V-06).

## 4. Google OAuth — PARTIALLY IMPLEMENTED (callback unhandled)

`useAuthFlow().google` (line 78–81) builds a real Supabase authorize URL:
```ts
window.location.href = `${VITE_SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(siteUrl + '/app')}`;
```
Provider must be enabled in the Supabase dashboard (external config, BLOCKED here). Critically, **nothing on `/app` parses the OAuth return** (no hash-token extraction, no `?code=` exchange, no session storage) — even with a configured provider, the user would land on `/app` unauthenticated. VERIFIED: authorize-URL construction. NOT IMPLEMENTED: callback/session handling.

## 5. Session persistence & refresh — NOT IMPLEMENTED

- No token storage (no localStorage/sessionStorage/cookie for auth tokens; `localStorage` in `store.tsx` holds only demo posts/tasks/notifications/brand under `promora:*` keys).
- No refresh-token flow, no expiry handling, no `onAuthStateChange`, no user-fetch (`GET /auth/v1/user`) anywhere.
- Consequence: every page load is anonymous; RLS (if ever applied) would deny all data access.

## 6. Password reset & recovery — PARTIALLY IMPLEMENTED (one endpoint broken)

- Forgot password (line 158/163): `supabaseAuth('recover', { email })` — correct endpoint/shape. VERIFIED as written; delivery depends on Supabase mail config (BLOCKED, no project).
- Reset password (line 178/184): `supabaseAuth('user', { password: pw }, 'PUT')` — **will fail against real Supabase**: `PUT /auth/v1/user` requires the user's JWT in `Authorization: Bearer …`, which `supabaseAuth` never sends (only `apikey`). The recovery session from the email link is also never captured. Severity: Medium (functional breakage, not a vuln).
- Email verification page (`VerifyEmail`, line 198): resend button only shows a toast when configured — no actual resend call. NOT IMPLEMENTED.

## 7. Protected routes — NOT IMPLEMENTED (client-side)

`src/App.tsx` renders all `/app/*` routes unconditionally inside `AppLayout`. There is **no auth check of any kind** — no token check, no redirect to `/login`. Anyone can open `/app`, `/app/accounts`, `/app/subscription`, etc. In demo mode this is intentional (labelled sample workspace), but there is no production path: flipping on a real database without adding guards would expose the full UI (data would still be RLS-denied, but the app would be unusable and misleading). Fix: auth guard component backed by a real session (see §10).

## 8. Logout & session revocation — NOT IMPLEMENTED

Both logout buttons (`layouts.tsx` sidebar; `Workspace.tsx` Settings "Log out everywhere") only show a toast ("Real sign-out is available once authentication is connected") and navigate home. No `POST /auth/v1/logout` call exists, so even if sessions existed they could not be revoked client-side. There is no server to revoke tokens from.

## 9. Access/refresh token handling — NOT IMPLEMENTED (discarded)

Tokens appear exactly once (`Auth.tsx:136`, presence check) and are never stored, logged, or transmitted again. No secrets were found in the repo (grep for key patterns: clean), and no real credentials exist to redact — `VITE_SUPABASE_ANON_KEY` would be the publishable anon key by design; the service-role key appears only as a commented placeholder in `.env.example`.

## 10. Admin / Super Admin authorization — NOT IMPLEMENTED (cosmetic gate)

- `AdminGuard` (`layouts.tsx:188`) asks the visitor to *pick* "Super Admin (demo)" or "Admin (demo)" from a dropdown, then sets `sessionStorage.setItem('promora:admin-demo', role)` (line 205). `AdminGate` in `App.tsx` checks only that this sessionStorage key exists.
- **Anyone can bypass it in seconds** (DevTools → set the key, or simply use the dropdown). Severity as a UI gate: High (it creates a false sense of protection). Actual data risk today: none, because admin screens render hardcoded demo arrays — there is no real admin data to steal.
- The *intended* server-side model exists only as SQL: `profiles.role` + `is_platform_admin()` (see DATABASE_SCHEMA_AND_RLS.md) — and that model is itself escapable via V-01 (self-promotion to `super_admin`). Authorization must be enforced server-side (RLS + Edge Functions with role checks); the sessionStorage gate must never be mistaken for security.

## 11. Summary table

| Capability | Status | Location |
|---|---|---|
| Supabase client init | PARTIALLY IMPLEMENTED | `src/lib/supabase.ts` (raw fetch, no supabase-js) |
| Email/password login | PARTIALLY IMPLEMENTED — token discarded | `Auth.tsx:107` |
| Registration | PARTIALLY IMPLEMENTED — token discarded | `Auth.tsx:135–136` |
| Google OAuth authorize | PARTIALLY IMPLEMENTED — no callback handling | `Auth.tsx:78–81` |
| Session persistence | NOT IMPLEMENTED | — |
| Token refresh | NOT IMPLEMENTED | — |
| Password recovery (request) | PARTIALLY IMPLEMENTED | `Auth.tsx:163` |
| Password reset (submit) | NOT IMPLEMENTED correctly — missing Bearer token | `Auth.tsx:184` + `supabase.ts:15` |
| Email verification resend | NOT IMPLEMENTED (toast only) | `Auth.tsx:198` |
| Protected routes | NOT IMPLEMENTED | `App.tsx` (no guard) |
| Logout / revocation | NOT IMPLEMENTED (toast only) | `layouts.tsx`, `Workspace.tsx` |
| Admin authorization | NOT IMPLEMENTED (sessionStorage theater) | `layouts.tsx:188–205` |
| Server-side role model | PARTIALLY IMPLEMENTED (SQL only, flawed) | migration lines 165–183 |

---

## ADDENDUM — Post-remediation status (migration 002)

Database-side items from this audit are **fixed** and test-verified (16/16, `npm run test:security`):
profile bootstrap on signup with fixed role `user` (V-06), role-escalation impossible via REST
(V-01: column revoke + trigger), and least-privilege grants assuming authenticated sessions.

**Still NOT IMPLEMENTED in the frontend (unchanged by 002):** session persistence/refresh, route
guards on `/app/*`, logout/revocation calls, password-reset Bearer handling, Google/Meta OAuth
callback handling. The `sessionStorage` admin gate remains a cosmetic demo gate — now safe only
because the server-side role model behind it (RLS + `is_platform_admin()`) can no longer be
self-escalated. Adopting `@supabase/supabase-js` with persisted sessions is the next required step
before any hosted project is connected. V-07/V-08: PARTIALLY FIXED. V-09: NOT FIXED (frontend).

---

## PHASE 2 UPDATE — Real Supabase Auth layer implemented (client-side)

Implemented with the official `@supabase/supabase-js` client (`src/lib/supabase.ts`:
`persistSession`, `autoRefreshToken`, `detectSessionInUrl`). New `src/lib/auth.tsx`
AuthProvider owns session state via `getSession()` + `onAuthStateChange`, loads the
authoritative role from the `profiles` table (never user metadata), and exposes
signIn/signUp/signOut (server-side refresh-token revocation)/sendPasswordReset/
updatePassword/resendVerification/signInWithGoogle (with sanitized `next` redirect).

- **Protected routes:** `RequireAuth` (`src/App.tsx`) guards all `/app/*`. With Supabase
  configured, no session ⇒ redirect to `/login?next=<intended>`; intended destinations are
  sanitized same-origin paths only (`src/lib/pure.ts`, unit-tested). `/register` alias added.
- **Admin:** `AdminGate` (`src/components/layouts.tsx`) requires a session AND
  `profiles.role ∈ {admin, super_admin}` when configured; the sessionStorage dropdown survives
  only as a clearly-labelled unconfigured-demo preview. RLS remains the security boundary.
- **Password recovery:** reset links land on `/reset-password` with a recovery session
  established by supabase-js; `PASSWORD_RECOVERY` events route there; invalid/expired links
  are detected and explained. Password change in Profile re-authenticates first.
- **Meta OAuth prep:** `src/lib/metaOAuth.ts` — crypto-random state (sessionStorage, one-time
  consumption, 10-min TTL, constant-time compare), dialog-URL builder, callback validation.
  Authorization codes are never persisted in the browser; token exchange remains server-side
  work (Meta still NOT connected).

**Verification:** `npm run test:auth` — 14 passed / 0 failed / 7 skipped. Executed: guard
matrix, redirect sanitization, admin-role predicate, Meta state generate/validate/expiry.
**BLOCKED (skipped, not passed):** session persistence across reload, token refresh on expiry,
logout revocation, Google callback session, recovery-session update, live admin restriction —
all require a live Supabase project + credentials, which do not exist in this repo/environment.
Demo mode (unconfigured) remains available only when `VITE_ENABLE_DEMO_DATA` is on; with a
configured backend, demo access is impossible. V-07/V-08: FIXED (client architecture) with live
verification BLOCKED. V-09: FIXED on the frontend (recovery Bearer session via supabase-js;
Meta state CSRF) pending live verification.

---

## PHASE 2.1 UPDATE — Independent review remediation (commit fixing review of 6022d03)

1. **Demo mode is now explicit opt-in.** `isDemoEnabled()` (`src/lib/pure.ts`) returns true only for the exact string `VITE_ENABLE_DEMO_DATA=true`; unset/false (production default) blocks demo access. `RequireAuth` already enforced this via `resolveGuard`; `AdminGate` now also checks `demoEnabled` before consulting sessionStorage and renders a hard "Backend not configured / access blocked" screen when demo is off. `.env.example` documents the opt-in and now includes `VITE_META_APP_ID`.
2. **Auth race conditions hardened** (`src/lib/auth.tsx`): profile-role loads carry a sequence number + owning user id; stale responses (delayed, or from a previous account after a switch) are discarded via `shouldApplyRoleResponse`; the previous user's role is cleared before each load; in-flight requests are invalidated on sign-out. `getSession()` rejection is caught and `loading` always resolves in `finally`.
3. **Logout guarantees:** local session/role/recovery state is cleared in `finally` even when remote revocation fails; the revocation error is returned and surfaced honestly in the UI ("Signed out locally, but server revocation failed: …") instead of claiming a clean server sign-out. Remote call wrapped by `signOutSafely` (never throws).

Regression evidence: `tests/auth` now 28 tests — **21 passed / 0 failed / 7 skipped-BLOCKED** (live-project behaviours unchanged). New executed tests: demo opt-in strictness + production-default blocked matrix, Web-Crypto-unavailable fail-closed (injected + global-removed), deterministic state from injected crypto, malformed/expired/future state rejection, role-race predicate (delayed + account-switch), signOutSafely network-failure resolution. Component-level React race/logout rendering is not covered by a DOM harness (no jsdom deps) — the underlying predicates are unit-tested; live verification remains BLOCKED pending a Supabase project.

---

## PHASE 2.2 UPDATE — Final hardening batch

1. **Demo defaults corrected.** `.env.example` now ships `VITE_ENABLE_DEMO_DATA=false` with an explicit "PROHIBITED IN PRODUCTION" prohibition (local dev may opt in via git-ignored `.env.local` only). Contradictory comments fixed in `.env.example` ("leave blank to run in demo mode"), `src/lib/supabase.ts` header (unconfigured ⇒ blocked unless explicitly opted in), README quick-start, and ENVIRONMENT_VARIABLES_TEMPLATE.md. A regression test reads `.env.example` and fails if the shipped default is ever `true` again or the prohibition disappears.
2. **Session-restoration race hardened.** `getSession()` captures the auth-event sequence (`authSeqRef`, incremented on every `onAuthStateChange`); a delayed restoration snapshot is applied only via `shouldApplyRestoredSession()` when no event intervened — auth events (INITIAL_SESSION/SIGNED_IN/SIGNED_OUT/account switch) always win over a stale snapshot, and `loading` resolves only on the current sequence. Sign-out also invalidates pending restorations.
3. **Deterministic regression tests added** (`tests/auth`, executed): event-before-restoration (deferred promise resolved after the event — stale snapshot discarded), account-switch during restore (previous account snapshot discarded), undisturbed restoration applies, shipped-env-file default/prohibition assertions.

Executed: auth **26 passed / 0 failed / 7 skipped-BLOCKED** (live Supabase behaviours unchanged, still BLOCKED); DB security **16/16**; typecheck exit 0; production build exit 0. All five Phase-2.1 fixes re-verified by their regression tests (crypto fail-closed, demo opt-in, race predicates, signOutSafely, verification suites). Live-project verification remains BLOCKED — no staging Supabase project exists in this environment.


---

## PHASE 2.3 UPDATE — Client/Admin login, Apple OAuth and email-verification hardening

This addendum supersedes the older Phase 2 / 2.2 statements above wherever they describe the current frontend as missing a session layer or say that no staging Supabase project exists.

### Implemented in source branch `arena/05371413-promora`

- Client authentication exposes Email/Password, Google OAuth and Apple OAuth. The separate `/admin/login` route has the same supported sign-in methods, but the Admin area is granted only after the protected `profiles.role` lookup returns `admin` or `super_admin`; client/workspace roles do not pass.
- Client Login no longer exposes the Admin portal link. Admin login remains directly available at `/admin/login` and AdminGate redirects unauthenticated visitors there.
- Supabase JS owns OAuth PKCE callback/session persistence. Google and Apple redirect destinations are sanitized; the Admin login requests `/admin` as its destination.
- Signup requiring confirmation routes to `/verify-email`. Signup and resend confirmation links target that route; the email address is carried in navigation state rather than a query parameter.
- Verification resend has a 60-second UI cooldown and handles Supabase's `over_email_send_rate_limit` / `email rate limit exceeded` response with a clear explanation. This client cooldown does not increase Supabase's server-side email quota.
- Password reset redirect allow-list documentation includes `/reset-password`; verification route documentation includes `/verify-email`.

### Automated verification — commit `8f181212c506c00dd7bf24440f117a3f8f97f6e7`

GitHub Actions runs #137 (push) and #138 (pull_request) both completed successfully. The push run recorded:

| Suite | Result |
|---|---:|
| Auth | 31 passed, 0 failed, 7 skipped (live-provider/session checks) |
| Media | 14 passed, 0 failed, 3 skipped |
| PostgreSQL security/RLS | 35/35 passed |
| Edge Function pure-module tests | 18 passed, 0 failed |
| TypeScript + production build | Passed |

Skipped live checks are BLOCKED, not passes: Google/Apple provider login, real SMTP delivery, and hosted session/recovery lifecycle still require configured provider credentials and end-to-end testing.

### Staging Supabase evidence (read-only)

The staging/test project `postora-ai-rls-test` (`nppeoxaamraysxxrgiak`) is active. A read-only count found one Auth user and one matching profile; that user's email is confirmed and the profile role is `user`. This confirms the profile bootstrap path has created a normal client role, but does not create or verify a platform-admin account.

Recent Auth logs contain one `mail.send` confirmation event and two HTTP 429 events with error code `over_email_send_rate_limit` during signup attempts. The logs also include invalid/expired one-time-token responses. These observations support the diagnosis that the reported email error is Supabase Auth's server-side mail rate limit, not just a frontend resend-button issue. A `mail.send` log is not proof of inbox delivery. Custom SMTP is still required for dependable delivery to arbitrary addresses, and actual inbox/provider tests remain pending.

### Remaining external blockers

- Google and Apple providers must be enabled and configured in Supabase Auth; their client IDs/secrets are not verified by the available project-management API.
- Configure custom SMTP in Supabase Auth and verify a real inbox receives confirmation and recovery mail.
- Run end-to-end sign-in, sign-out, recovery and Admin-vs-client authorization tests using real staging accounts. Do not grant `admin` by editing user metadata; use the protected server-side role process.
- The CI workflow now triggers on pushes to `arena/05371413-promora` as well as the existing audit branch.

Production remains untouched; PR #1 remains open and unmerged. Payment/Stripe work remains on hold.
