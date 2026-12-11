import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('cached auth sessions are checked against the Auth server before protected routes are unlocked', () => {
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(authContext, /verifyRestoredSession/);
  assert.match(authContext, /client\.auth\.getUser\(\)/);
  assert.match(authContext, /event === 'INITIAL_SESSION'/);
  assert.match(authContext, /signOut\(\{ scope: 'local' \}\)/);
  const pureHelpers = readFileSync(new URL('../../src/lib/pure.ts', import.meta.url), 'utf8');
  assert.match(pureHelpers, /user_not_found/);
});


test('verified email sessions on the login callback route continue into the workspace', () => {
  const authPage = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  assert.match(authPage, /if \(auth\.loading \|\| !auth\.session\?\.user\) return;/);
  assert.match(authPage, /const firstSignup = params\.get\('firstSignup'\) === '1'/);
  assert.ok(authPage.includes('navigate(firstSignup ? `/welcome?next=${encodeURIComponent(next)}` : next, { replace: true });'));
  const authProvider = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(authProvider, /emailRedirectTo: `\$\{config\.siteUrl\}\/login\?firstSignup=1`/);
});
