import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Supabase session storage follows Remember me without storing passwords', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /storage:\s*authStorage/);
  assert.match(client, /persistSession:\s*true/);
  assert.match(client, /autoRefreshToken:\s*true/);
  assert.match(client, /sessionStorage/);
  assert.match(client, /localStorage/);
  assert.match(client, /export function setRememberSession\(remember: boolean\)/);
  assert.match(client, /export function getRememberSessionPreference\(\)/);
  assert.doesNotMatch(client, /password\s*:/i, 'password values must never be configured or persisted by the client');
});

test('Login and signup both expose Remember me and apply it before authentication', () => {
  const auth = read('../../src/pages/Auth.tsx');
  assert.equal((auth.match(/Remember me on this device/g) ?? []).length, 2);
  assert.match(auth, /setRememberSession\(remember\);\s*const \{ error \} = await auth\.signIn/);
  assert.match(auth, /setRememberSession\(remember\);\s*const \{ error, needsEmailConfirm \} = await auth\.signUp/);
});

test('email confirmation carries first-signup intent across devices; returning login goes straight to its destination', () => {
  const auth = read('../../src/pages/Auth.tsx');
  const provider = read('../../src/lib/auth.tsx');
  const app = read('../../src/App.tsx');
  assert.match(provider, /emailRedirectTo: `\$\{config\.siteUrl\}\/login\?firstSignup=1`/);
  assert.match(provider, /options: \{ emailRedirectTo: `\$\{config\.siteUrl\}\/login\?firstSignup=1` \}/);
  assert.match(auth, /const firstSignup = params\.get\('firstSignup'\) === '1'/);
  assert.ok(auth.includes('navigate(firstSignup ? `/welcome?next=${encodeURIComponent(next)}` : next, { replace: true });'));
  assert.match(app, /path="\/welcome" element=\{<Welcome \/>\}/);
});

test('Welcome screen uses the PROMORA robot and an explicit Continue to Dashboard action', () => {
  const welcome = read('../../src/pages/Welcome.tsx');
  assert.match(welcome, /robot-hero\.png/);
  assert.match(welcome, /Continue to Dashboard/);
  assert.match(welcome, /navigate\(next, \{ replace: true \}\)/);
});

test('auth storage recovers a Supabase token from the alternate browser store', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /const fallback = persistent \? window\.sessionStorage : window\.localStorage/);
  assert.match(client, /const legacy = fallback\.getItem\(key\)/);
  assert.match(client, /preferred\.setItem\(key, legacy\)/);
  assert.match(client, /fallback\.removeItem\(key\)/);
});

test('auth callback origin follows the active Preview hostname, not a build-time URL', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /siteUrl: typeof window !== 'undefined' \? window\.location\.origin/);
});

test('Supabase auth subscription stays mounted across React Router navigation', () => {
  const provider = read('../../src/lib/auth.tsx');
  assert.ok(provider.includes('const navigateRef = useRef(navigate);'));
  assert.ok(provider.includes('navigateRef.current = navigate;'));
  assert.ok(provider.includes("navigateRef.current('/reset-password'"));
  const effectStart = provider.indexOf('const { data: sub } = client.auth.onAuthStateChange');
  const effectEnd = provider.indexOf('  }, [loadRole]);', effectStart);
  assert.ok(effectStart >= 0 && effectEnd > effectStart, 'auth listener effect must have a stable dependency list');
  const subscriptionEffect = provider.slice(effectStart, effectEnd);
  assert.doesNotMatch(subscriptionEffect, /navigate(?!Ref)/, 'navigation identity must not restart the Supabase listener');
});

test('password login and immediate-session signup publish the returned session before navigation', () => {
  const provider = read('../../src/lib/auth.tsx');
  assert.match(provider, /const \{ data, error \} = await supabase\.auth\.signInWithPassword/);
  assert.match(provider, /if \(!error && data\.session\) \{\s*setSession\(data\.session\);\s*setLoading\(false\);/);
  assert.match(provider, /if \(data\.session\) \{\s*setSession\(data\.session\);\s*setLoading\(false\);/);
});

test('public brand and Home navigation keep an authenticated visitor in the workspace', () => {
  const layouts = read('../../src/components/layouts.tsx');
  assert.match(layouts, /const auth = useAuth\(\)/);
  assert.match(layouts, /const workspaceHome = auth\.session \|\| auth\.loading \? '\/app' : '\/'/);
  assert.match(layouts, /<Link to=\{workspaceHome\} aria-label=\{workspaceHome === '\/app' \? 'Open PROMORA workspace' : 'PROMORA home'\}>/);
  assert.match(layouts, /item\.to === '\/' \? workspaceHome/);
  assert.match(layouts, /const target = to === '\/' \? workspaceHome : to/);
  assert.match(layouts, /Open Workspace/);
});
