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
