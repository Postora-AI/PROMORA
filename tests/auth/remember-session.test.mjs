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

test('Auth callbacks use the actual Preview origin instead of a shared fixed Worker URL', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /siteUrl: typeof window !== 'undefined' \? window\.location\.origin/);
});

test('Login and signup both expose Remember me and apply it before authentication', () => {
  const auth = read('../../src/pages/Auth.tsx');
  assert.equal((auth.match(/Remember me on this device/g) ?? []).length, 2);
  assert.match(auth, /setRememberSession\(remember\);\s*const \{ error \} = await auth\.signIn/);
  assert.match(auth, /setRememberSession\(remember\);\s*const \{ error, needsEmailConfirm \} = await auth\.signUp/);
});

test('new account confirmation resumes at the welcome screen; returning login keeps its destination', () => {
  const auth = read('../../src/pages/Auth.tsx');
  const app = read('../../src/App.tsx');
  assert.match(auth, /promora:pending-welcome/);
  assert.match(auth, /navigate\(firstWelcome \? `\/welcome\?next=/);
  assert.match(auth, /navigate\(`\/welcome\?next=/);
  assert.match(app, /path="\/welcome" element=\{<Welcome \/>\}/);
});

test('Welcome screen uses the PROMORA robot and an explicit Continue to Dashboard action', () => {
  const welcome = read('../../src/pages/Welcome.tsx');
  assert.match(welcome, /robot-hero\.png/);
  assert.match(welcome, /Continue to Dashboard/);
  assert.match(welcome, /navigate\(next, \{ replace: true \}\)/);
});
