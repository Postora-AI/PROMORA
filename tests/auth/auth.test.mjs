// PROMORA Phase-2 auth tests — Node built-in test runner, zero extra deps.
// EXECUTED logic: pure guard decisions, redirect sanitization, admin-role
// predicate, and Meta OAuth state generation/validation (src/lib/pure.ts,
// src/lib/metaOAuth.ts — imported directly, Node type-stripping).
// BLOCKED (skipped, requires a live Supabase project + credentials):
// session persistence across reload, token refresh on expiry, logout
// revocation, Google OAuth callback, password-recovery session flow,
// live admin-route restriction. These must be re-run against staging.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEmail, sanitizeNextPath, resolveAuthSiteUrl, resolveGuard, isAdminRole, timingSafeEqual, isDemoEnabled, shouldApplyRoleResponse, shouldApplyRestoredSession, signOutSafely } from '../../src/lib/pure.ts';
import { readFileSync } from 'node:fs';
import {
  generateOAuthState, isStateFresh, buildMetaAuthUrl,
  parseMetaCallback, validateMetaCallback, META_STATE_TTL_MS,
} from '../../src/lib/metaOAuth.ts';

// ---------- Auth redirect origin (never let stale build env send users to localhost) ----------
test('resolveAuthSiteUrl prefers the active app origin over stale VITE_SITE_URL', () => {
  assert.equal(resolveAuthSiteUrl('https://preview.promora.example/', 'http://localhost:3000'), 'https://preview.promora.example');
  assert.equal(resolveAuthSiteUrl('http://localhost:5173/', 'https://production.example'), 'http://localhost:5173');
  assert.equal(resolveAuthSiteUrl(undefined, 'https://configured.example/'), 'https://configured.example');
  assert.equal(resolveAuthSiteUrl(undefined, undefined), '');
});

// ---------- sanitizeNextPath (intended-destination retention, open-redirect defence) ----------
test('sanitizeNextPath accepts same-origin paths', () => {
  assert.equal(sanitizeNextPath('/app/agent'), '/app/agent');
  assert.equal(sanitizeNextPath('/app/calendar?m=2026-01'), '/app/calendar?m=2026-01');
  assert.equal(sanitizeNextPath('/admin'), '/admin');
});
test('sanitizeNextPath rejects open redirects and loops', () => {
  assert.equal(sanitizeNextPath('//evil.example/phish'), '/app');
  assert.equal(sanitizeNextPath('https://evil.example'), '/app');
  assert.equal(sanitizeNextPath('/\\evil.example'), '/app');
  assert.equal(sanitizeNextPath('/login'), '/app');
  assert.equal(sanitizeNextPath('/signup?next=/app'), '/app');
  assert.equal(sanitizeNextPath(''), '/app');
  assert.equal(sanitizeNextPath(null), '/app');
  assert.equal(sanitizeNextPath(undefined), '/app');
  assert.equal(sanitizeNextPath('/' + 'a'.repeat(600)), '/app');
});

// ---------- resolveGuard (protected routes) ----------
test('guard: configured + session => allow', () => {
  assert.equal(resolveGuard({ configured: true, demoEnabled: true, loading: false, hasSession: true }), 'allow');
});
test('guard: configured + no session => redirect-login (even if demo enabled)', () => {
  assert.equal(resolveGuard({ configured: true, demoEnabled: true, loading: false, hasSession: false }), 'redirect-login');
  assert.equal(resolveGuard({ configured: true, demoEnabled: false, loading: false, hasSession: false }), 'redirect-login');
});
test('guard: configured + loading => loading (no flash of protected content)', () => {
  assert.equal(resolveGuard({ configured: true, demoEnabled: true, loading: true, hasSession: false }), 'loading');
});
test('guard: unconfigured + demo on => demo-allow; demo off => blocked', () => {
  assert.equal(resolveGuard({ configured: false, demoEnabled: true, loading: false, hasSession: false }), 'demo-allow');
  assert.equal(resolveGuard({ configured: false, demoEnabled: false, loading: false, hasSession: false }), 'unconfigured-blocked');
});

// ---------- isAdminRole (server profiles.role only) ----------
test('admin login route is distinct and admin gate redirects unauthenticated users to it', () => {
  const app = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8');
  const layouts = readFileSync(new URL('../../src/components/layouts.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('path="/admin/login" element={<AdminLogin />}'));
  assert.ok(layouts.includes('Navigate to="/admin/login"'));
});
test('isAdminRole accepts only admin/super_admin', () => {
  assert.equal(isAdminRole('admin'), true);
  assert.equal(isAdminRole('super_admin'), true);
  assert.equal(isAdminRole('user'), false);
  assert.equal(isAdminRole('workspace_owner'), false);
  assert.equal(isAdminRole('workspace_member'), false);
  assert.equal(isAdminRole(null), false);
  assert.equal(isAdminRole(undefined), false);
  assert.equal(isAdminRole('Super Admin (demo)'), false);
});

// ---------- timingSafeEqual ----------
test('timingSafeEqual correctness', () => {
  assert.equal(timingSafeEqual('abc123', 'abc123'), true);
  assert.equal(timingSafeEqual('abc123', 'abc124'), false);
  assert.equal(timingSafeEqual('abc', 'abcd'), false);
  assert.equal(timingSafeEqual('', ''), true);
});

// ---------- Meta OAuth state (CSRF) ----------
test('generateOAuthState: 43-char base64url, unique per call', () => {
  const a = generateOAuthState(); const b = generateOAuthState();
  assert.equal(a.length, 43);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(a, b);
});
test('isStateFresh honours TTL window', () => {
  const now = 1_000_000;
  assert.equal(isStateFresh(now, now), true);
  assert.equal(isStateFresh(now - META_STATE_TTL_MS, now), true);
  assert.equal(isStateFresh(now - META_STATE_TTL_MS - 1, now), false);
  assert.equal(isStateFresh(now + 1000, now), false);
});
test('buildMetaAuthUrl carries client_id, redirect_uri, scopes, state, response_type=code', () => {
  const url = buildMetaAuthUrl({ appId: '123', redirectUri: 'https://app.example/app/accounts', scopes: ['pages_show_list', 'publish_video'], state: 'STATE_X' });
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://www.facebook.com/v21.0/dialog/oauth');
  assert.equal(u.searchParams.get('client_id'), '123');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://app.example/app/accounts');
  assert.equal(u.searchParams.get('scope'), 'pages_show_list,publish_video');
  assert.equal(u.searchParams.get('state'), 'STATE_X');
  assert.equal(u.searchParams.get('response_type'), 'code');
});
test('parseMetaCallback extracts code/state/error', () => {
  assert.deepEqual(parseMetaCallback('?code=ABC&state=XYZ'), { code: 'ABC', state: 'XYZ', error: null, errorReason: null });
  const err = parseMetaCallback('?error=access_denied&error_reason=user_denied');
  assert.equal(err.error, 'access_denied');
  assert.equal(err.errorReason, 'user_denied');
});
test('validateMetaCallback: valid round-trip passes', () => {
  const now = Date.now();
  const v = validateMetaCallback({ code: 'CODE1', state: 'S1', error: null, errorReason: null }, 'S1', now, now + 1000);
  assert.deepEqual(v, { ok: true, code: 'CODE1' });
});
test('validateMetaCallback rejects tampered/expired/missing state and provider errors', () => {
  const now = Date.now();
  const base = { code: 'C', state: 'S', error: null, errorReason: null };
  assert.equal(validateMetaCallback({ ...base, state: 'FORGED' }, 'S', now, now).reason, 'state-mismatch');
  assert.equal(validateMetaCallback(base, null, now, now).reason, 'missing-state');
  assert.equal(validateMetaCallback(base, 'S', null, now).reason, 'state-expired');
  assert.equal(validateMetaCallback(base, 'S', now - META_STATE_TTL_MS - 5, now).reason, 'state-expired');
  assert.equal(validateMetaCallback({ code: null, state: 'S', error: null, errorReason: null }, 'S', now, now).reason, 'missing-code');
  assert.equal(validateMetaCallback({ code: null, state: null, error: 'access_denied', errorReason: null }, 'S', now, now).reason, 'provider-error');
  assert.equal(validateMetaCallback({ code: null, state: null, error: null, errorReason: null }, 'S', now, now).reason, 'no-callback');
});

// ---------- BLOCKED live-project behaviours (honest skips, not passes) ----------
test('session persistence across reload (live Supabase)', { skip: 'BLOCKED: requires live Supabase project + credentials' }, () => {});
test('expired session auto-refresh (live Supabase)', { skip: 'BLOCKED: requires live Supabase project + credentials' }, () => {});
test('logout revokes refresh token (live Supabase)', { skip: 'BLOCKED: requires live Supabase project + credentials' }, () => {});
test('unauthorized route access redirects with intended destination (live Supabase)', { skip: 'BLOCKED: requires live Supabase project; guard logic unit-tested above' }, () => {});
test('client auth UI offers configured Google and email providers without an inactive Apple button', () => {
  const authPage = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(authPage, /Continue with Google/);
  assert.doesNotMatch(authPage, /Continue with Apple/);
  assert.match(authPage, /type="email"/);
  assert.match(authContext, /provider: 'google'/);
});
test('client login does not expose the separate admin portal entry point', () => {
  const authPage = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  const clientLogin = authPage.slice(authPage.indexOf('export function Login()'), authPage.indexOf('export function AdminLogin()'));
  assert.doesNotMatch(clientLogin, /Admin portal|\/admin\/login/);
  assert.match(authPage, /export function AdminLogin\(\)/);
});
test('signup and resend confirmation links open the authenticated personalized welcome screen', () => {
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.equal((authContext.match(/emailRedirectTo: `\$\{config\.siteUrl\}\/welcome`/g) ?? []).length, 2);
  assert.doesNotMatch(authContext, /emailRedirectTo: `\$\{config\.siteUrl\}\/verify-email`/);
});
test('normalizeEmail trims whitespace and lowercases email addresses', () => {
  assert.equal(normalizeEmail('  PROMORA.User+Test@GMAIL.COM  '), 'promora.user+test@gmail.com');
  assert.equal(normalizeEmail('user@example.com'), 'user@example.com');
  assert.equal(normalizeEmail('  '), '');
});

test('email authentication normalizes whitespace and letter case for sign-in, signup, reset, and resend', () => {
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  const pure = readFileSync(new URL('../../src/lib/pure.ts', import.meta.url), 'utf8');
  assert.match(pure, /normalizeEmail = \(email: string\) => email\.trim\(\)\.toLowerCase\(\)/);
  assert.match(authContext, /signInWithPassword\(\{ email: normalizeEmail\(email\), password \}\)/);
  assert.match(authContext, /email: normalizeEmail\(email\), password,/);
  assert.match(authContext, /resetPasswordForEmail\(normalizeEmail\(email\),/);
  assert.match(authContext, /type: 'signup', email: normalizeEmail\(email\)/);
});

test('signup directs unverified accounts to verification and throttles resend requests', () => {
  const authPage = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  assert.match(authPage, /verify-email\?sentAt=/);
  assert.match(authPage, /state: \{ email \}/);
  assert.doesNotMatch(authPage, /verify-email\?email=/);
  assert.match(authPage, /setCooldown\(60\)/);
  assert.match(authPage, /Resend available in \$\{cooldown\}s/);
  assert.match(authPage, /Supabase is temporarily limiting verification emails/);
});
test('Google OAuth callback establishes session (live Supabase)', { skip: 'BLOCKED: requires Google provider enabled in Supabase dashboard' }, () => {});
test('password recovery callback + update (live Supabase)', { skip: 'BLOCKED: requires live Supabase project + mail delivery' }, () => {});
test('admin route restriction with real profiles.role (live Supabase)', { skip: 'BLOCKED: requires live Supabase project; DB-level role tampering covered by tests/security (16/16)' }, () => {});

// ---------- Phase 2.1 regressions ----------
test('isDemoEnabled is explicit opt-in only (production default = blocked)', () => {
  assert.equal(isDemoEnabled('true'), true);
  assert.equal(isDemoEnabled('false'), false);
  assert.equal(isDemoEnabled(undefined), false);
  assert.equal(isDemoEnabled(null), false);
  assert.equal(isDemoEnabled('1'), false);
  assert.equal(isDemoEnabled('TRUE'), false);
  assert.equal(isDemoEnabled('yes'), false);
  assert.equal(isDemoEnabled(''), false);
});
test('production configuration: unconfigured + demo not opted in => blocked everywhere', () => {
  const demoEnabled = isDemoEnabled(undefined);
  assert.equal(resolveGuard({ configured: false, demoEnabled, loading: false, hasSession: false }), 'unconfigured-blocked');
  assert.equal(resolveGuard({ configured: false, demoEnabled: isDemoEnabled('true'), loading: false, hasSession: false }), 'demo-allow');
});
test('generateOAuthState fails closed when Web Crypto is unavailable', () => {
  assert.throws(() => generateOAuthState(null), /Web Crypto/);
  assert.throws(() => generateOAuthState({}), /Web Crypto/);
  assert.throws(() => generateOAuthState({ getRandomValues: 'not-a-function' }), /Web Crypto/);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    assert.throws(() => generateOAuthState(), /Web Crypto/);
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
  }
});
test('generateOAuthState uses the injected crypto source (deterministic bytes)', () => {
  const fake = { getRandomValues: (arr) => { arr.forEach((_, i) => { arr[i] = i; }); return arr; } };
  const state = generateOAuthState(fake);
  const expected = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64url');
  assert.equal(state, expected);
  assert.equal(state.length, 43);
});
test('malformed OAuth states are rejected', () => {
  const now = Date.now();
  const base = { code: 'C', state: 'S', error: null, errorReason: null };
  assert.equal(validateMetaCallback({ ...base, state: '' }, 'S', now, now).reason, 'missing-state');
  assert.equal(validateMetaCallback(base, '', now, now).reason, 'missing-state');
  assert.equal(validateMetaCallback(base, 'S', NaN, now).reason, 'state-expired');
  assert.equal(validateMetaCallback(base, 'S', -1, now).reason, 'state-expired');
  assert.equal(validateMetaCallback(base, 'S', now + 60000, now).reason, 'state-expired');
  assert.deepEqual(parseMetaCallback(''), { code: null, state: null, error: null, errorReason: null });
  assert.equal(validateMetaCallback(parseMetaCallback(''), 'S', now, now).reason, 'no-callback');
});
test('role race guard: delayed stale response cannot overwrite current user', () => {
  assert.equal(shouldApplyRoleResponse(3, 3, 'user-a', 'user-a'), true);
  assert.equal(shouldApplyRoleResponse(3, 4, 'user-a', 'user-b'), false);
  assert.equal(shouldApplyRoleResponse(3, 3, 'user-a', 'user-b'), false);
  assert.equal(shouldApplyRoleResponse(3, 3, 'user-a', null), false);
});
test('signOutSafely: network failure resolves with error instead of throwing', async () => {
  const rejected = await signOutSafely(async () => { throw new Error('network unreachable'); });
  assert.equal(rejected.error, 'network unreachable');
  const remoteError = await signOutSafely(async () => ({ error: { message: 'server 500' } }));
  assert.equal(remoteError.error, 'server 500');
  const ok = await signOutSafely(async () => ({ error: null }));
  assert.equal(ok.error, null);
});
test('shipped .env.example defaults demo OFF and prohibits production demo mode', () => {
  const env = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
  assert.match(env, /^VITE_ENABLE_DEMO_DATA=false$/m);
  assert.doesNotMatch(env, /^VITE_ENABLE_DEMO_DATA=true$/m);
  assert.match(env, /PROHIBITED IN PRODUCTION/i);
});
test('shouldApplyRestoredSession: only an undisturbed sequence may apply', () => {
  assert.equal(shouldApplyRestoredSession(0, 0), true);
  assert.equal(shouldApplyRestoredSession(0, 1), false);
  assert.equal(shouldApplyRestoredSession(5, 9), false);
});
test('restoration race: auth event before delayed getSession() wins (deterministic)', async () => {
  let latestSeq = 0;
  let applied = 'initial';
  const restoreSeq = latestSeq;
  let resolveGetSession;
  const pending = new Promise((res) => { resolveGetSession = res; });
  const restorePromise = pending.then((snapshot) => {
    if (shouldApplyRestoredSession(restoreSeq, latestSeq)) applied = snapshot;
  });
  latestSeq++;
  applied = 'from-event';
  resolveGetSession('stale-snapshot');
  await restorePromise;
  assert.equal(applied, 'from-event');
});
test('restoration race: account switch during restore discards previous account snapshot', async () => {
  let latestSeq = 0;
  let appliedUser = null;
  const restoreSeq = latestSeq;
  let resolveGetSession;
  const pending = new Promise((res) => { resolveGetSession = res; });
  const restorePromise = pending.then((snapshotUser) => {
    if (shouldApplyRestoredSession(restoreSeq, latestSeq)) appliedUser = snapshotUser;
  });
  latestSeq++;
  appliedUser = 'user-b';
  resolveGetSession('user-a-stale');
  await restorePromise;
  assert.equal(appliedUser, 'user-b');
});
test('restoration without intervening events applies the snapshot', async () => {
  let latestSeq = 0;
  let applied = null;
  const restoreSeq = latestSeq;
  const snapshot = await Promise.resolve('restored-session');
  if (shouldApplyRestoredSession(restoreSeq, latestSeq)) applied = snapshot;
  assert.equal(applied, 'restored-session');
});
test('workspace PROMORA logo keeps signed-in users inside the dashboard', () => {
  const layouts = readFileSync(new URL('../../src/components/layouts.tsx', import.meta.url), 'utf8');
  assert.ok(layouts.includes('aria-label="Return to workspace"'));
  assert.ok(layouts.includes("const { session } = useAuth();"));
  assert.ok(layouts.includes("to={session ? '/app' : '/'}"));
  assert.ok(layouts.includes('>Dashboard</Link>'));
});
test('Supabase browser client persists sessions and refreshes tokens', () => {
  const client = readFileSync(new URL('../../src/lib/supabase.ts', import.meta.url), 'utf8');
  assert.match(client, /persistSession:\s*true/);
  assert.match(client, /autoRefreshToken:\s*true/);
  assert.match(client, /detectSessionInUrl:\s*true/);
});
test('first authenticated visit displays PROMORA welcome before workspace', () => {
  const app = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8');
  const welcome = readFileSync(new URL('../../src/pages/Welcome.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('path="/welcome" element={<Welcome />}'));
  assert.ok(app.includes('!hasSeenWelcome(session.user.id)'));
  assert.ok(welcome.includes('promora:welcome-seen:'));
  assert.ok(welcome.includes('Continue to PROMORA'));
  assert.ok(welcome.includes('user_metadata'));
  assert.ok(welcome.includes('navigate(next, { replace: true })'));
});
test('every successful email login and signup opens the robot welcome before the requested workspace', () => {
  const authPage = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  const welcome = readFileSync(new URL('../../src/pages/Welcome.tsx', import.meta.url), 'utf8');
  assert.ok(authPage.includes('navigate(`/welcome?next=${encodeURIComponent(next)}`, { replace: true })'));
  assert.ok(authPage.includes('auth.signInWithGoogle(welcomePath)'));
  assert.ok(welcome.includes('Continue to PROMORA'));
});
test('welcome acknowledgement falls back from localStorage to sessionStorage and memory', () => {
  const welcome = readFileSync(new URL('../../src/pages/Welcome.tsx', import.meta.url), 'utf8');
  assert.ok(welcome.includes('const welcomeSeenInMemory = new Set<string>()'));
  assert.ok(welcome.includes('welcomeSeenInMemory.has(userId)'));
  assert.ok(welcome.includes('welcomeSeenInMemory.add(userId)'));
  assert.ok(welcome.includes("['localStorage', 'sessionStorage'] as const"));
  assert.ok(welcome.includes('window[storageName].getItem'));
  assert.ok(welcome.includes('window[storageName].setItem'));
  assert.ok(welcome.includes('Access to this storage may be blocked'));
});


test('Google OAuth uses the current app origin and a sanitized dashboard destination', () => {
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(authContext, /provider: 'google'/);
  assert.match(authContext, /const dest = sanitizeNextPath\(next, '\/app'\)/);
  assert.match(authContext, /redirectTo: `\$\{config\.siteUrl\}\$\{dest\}`/);
});

test('welcome entrance and continue hand-off use cinematic fade transitions', () => {
  const welcome = readFileSync(new URL('../../src/pages/Welcome.tsx', import.meta.url), 'utf8');
  const layouts = readFileSync(new URL('../../src/components/layouts.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8');
  assert.match(welcome, /setTimeout\(\(\) => navigate\(next, \{ replace: true \}\), 420\)/);
  assert.match(welcome, /welcome-screen--exit/);
  assert.match(layouts, /workspace-route-enter/);
  assert.match(css, /@keyframes promora-welcome-enter/);
  assert.match(css, /@keyframes promora-welcome-exit/);
  assert.match(css, /@keyframes promora-workspace-enter/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('first-visit welcome preserves the originally requested protected route', () => {
  const app = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8');
  const welcome = readFileSync(new URL('../../src/pages/Welcome.tsx', import.meta.url), 'utf8');
  assert.match(app, /\/welcome\?next=\$\{encodeURIComponent\(loc\.pathname \+ loc\.search\)\}/);
  assert.match(welcome, /sanitizeNextPath\(params\.get\('next'\), '\/app'\)/);
  assert.match(welcome, /navigate\(next, \{ replace: true \}\)/);
});

test('password recovery uses the active origin and requires a valid recovery session', () => {
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  const authPage = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  assert.match(authContext, /resetPasswordForEmail\(normalizeEmail\(email\), \{\s*redirectTo: `\$\{config\.siteUrl\}\/reset-password`/);
  assert.match(authContext, /event === 'PASSWORD_RECOVERY'/);
  assert.match(authContext, /updateUser\(\{ password \}\)/);
  assert.match(authPage, /auth\.configured && !auth\.loading && !auth\.session/);
});
