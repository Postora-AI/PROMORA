import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Remember me selects local or tab session storage without storing passwords', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /storage: authStorage/);
  assert.match(client, /persistSession: true/);
  assert.match(client, /autoRefreshToken: true/);
  assert.match(client, /sessionStorage/);
  assert.match(client, /localStorage/);
  assert.match(client, /export function setRememberSession\(remember: boolean\)/);
  assert.match(client, /export function getRememberSessionPreference\(\)/);
  assert.doesNotMatch(client, /password\s*:/i);
});

test('Login and Signup expose Remember me and apply it before authentication', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.equal((page.match(/Remember me on this device/g) ?? []).length, 2);
  assert.match(page, /setRememberSession\(remember\);\s*const \{ error \} = await auth\.signIn/);
  assert.match(page, /setRememberSession\(remember\);\s*const \{ error, needsEmailConfirm \} = await auth\.signUp/);
});

test('auth listener stays mounted across navigation and publishes returned sessions immediately', () => {
  const provider = read('../../src/lib/auth.tsx');
  assert.ok(provider.includes('const navigateRef = useRef(navigate);'));
  assert.ok(provider.includes('navigateRef.current = navigate;'));
  assert.ok(provider.includes("navigateRef.current('/reset-password'"));
  assert.ok(provider.includes('  }, [loadRole]);'));
  assert.match(provider, /if \(!error && data\.session\) \{\s*setSession\(data\.session\);\s*setLoading\(false\);/);
  assert.match(provider, /if \(data\.session\) \{\s*setSession\(data\.session\);\s*setLoading\(false\);/);
});

test('authenticated public home and logo links return to Dashboard or workspace', () => {
  const layouts = read('../../src/components/layouts.tsx');
  assert.match(layouts, /const workspaceHome = auth\.session \|\| auth\.loading \? '\/app' : '\/'/);
  assert.match(layouts, /<Link to=\{workspaceHome\}/);
  assert.match(layouts, /Dashboard/);
  assert.match(layouts, /to=\{admin \? "\/admin" : "\/app"\}/);
});
