import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldApplyRestoredSession, resolveGuard, resolvePublicHeaderMode } from '../../src/lib/pure.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const layouts = read('../../src/components/layouts.tsx');
const app = read('../../src/App.tsx');
const auth = read('../../src/lib/auth.tsx');
const supabase = read('../../src/lib/supabase.ts');
const authPage = read('../../src/pages/Auth.tsx');

test('all public and workspace logo placements are links to the public homepage', () => {
  const logoLinks = [...layouts.matchAll(/<Link\b[^>]*to="\/"[^>]*>[\s\S]*?<Logo[\s\S]*?<\/Link>/g)];
  assert.ok(logoLinks.length >= 4, `expected header, both footers, and workspace sidebar logo links; found ${logoLinks.length}`);
  assert.match(app, /<Link to="\/" aria-label="PROMORA home"[^>]*><Logo size=\{52\}/);
  assert.match(authPage, /<Link to="\/"[^>]*><Logo \/><\/Link>/);
  assert.match(authPage, /<Link to="\/"[^>]*><Logo \/><\/Link>/);
  for (const link of [...logoLinks.map(x => x[0]), ...[app, authPage]]) {
    const relevant = typeof link === 'string' ? link : '';
    if (relevant) assert.doesNotMatch(relevant, /signOut\(|localStorage\.(clear|removeItem)|sessionStorage\.(clear|removeItem)/);
  }
  assert.match(layouts, /<Link to="\/" onClick=\{\(\) => setOpen\(false\)\}><Logo size=\{38\}/);
});

test('homepage header switches auth actions to Dashboard for a valid session, including mobile menu', () => {
  assert.match(layouts, /const \{ session, loading: authLoading \} = useAuth\(\)/);
  assert.match(layouts, /const headerMode = resolvePublicHeaderMode\(authLoading, Boolean\(session\?\.user\)\)/);
  assert.match(layouts, /const authenticated = headerMode === 'authenticated'/);
  assert.match(layouts, /!authLoading && \(authenticated \? \([\s\S]*?<Link to="\/app"[^>]*>Dashboard<\/Link>/);
  assert.match(layouts, /<Link to="\/login"[^>]*>Log in<\/Link>/);
  assert.match(layouts, /<Link to="\/signup"[^>]*>Start Free<\/Link>/);
  assert.match(layouts, /authenticated \? \([\s\S]*?<Link to="\/app" onClick=\{\(\) => setOpen\(false\)\}[^>]*>Dashboard<\/Link>/);
  assert.match(app, /<Route path="\/" element=\{<Home \/>\} \/>/);
  assert.match(app, /<Route element=\{<RequireAuth \/>\}>[\s\S]*?<Route path="\/app" element=\{<Overview \/>\}/);
});

test('AuthProvider keeps one stable listener across route changes and tears it down on unmount', () => {
  const effect = auth.slice(auth.indexOf('useEffect(() => {\n    if (!supabase)'), auth.indexOf('\n  const signIn = useCallback'));
  assert.match(effect, /supabase\.auth\.onAuthStateChange/);
  assert.match(effect, /sub\.subscription\.unsubscribe\(\)/);
  assert.match(effect, /\}, \[loadRole\]\);/);
  assert.doesNotMatch(effect, /\}, \[loadRole, navigate\]\);/);
  assert.match(effect, /navigateRef\.current\('\/reset-password'/);
  assert.match(effect, /queueMicrotask\(\(\) => \{ if \(active && mounted\.current\) void loadRole\(userId\); \}\)/);
  assert.match(supabase, /persistSession:\s*true/);
  assert.match(supabase, /autoRefreshToken:\s*true/);
});

test('auth-aware header exposes Dashboard only after a restored session is known', () => {
  assert.equal(resolvePublicHeaderMode(true, false), 'loading');
  assert.equal(resolvePublicHeaderMode(false, true), 'authenticated');
  assert.equal(resolvePublicHeaderMode(false, false), 'guest');
});

test('session restore survives refresh semantics and authenticated routes stay protected', () => {
  // A normal refresh snapshot applies when no newer auth event has won the race.
  assert.equal(shouldApplyRestoredSession(4, 4), true);
  // If an auth event arrives during restoration, that newer session state wins.
  assert.equal(shouldApplyRestoredSession(4, 5), false);
  assert.equal(resolveGuard({ configured: true, demoEnabled: false, loading: false, hasSession: true }), 'allow');
  assert.equal(resolveGuard({ configured: true, demoEnabled: false, loading: false, hasSession: false }), 'redirect-login');
});
