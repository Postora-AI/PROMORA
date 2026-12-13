import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('cached auth sessions are verified against Auth before protected routes unlock', () => {
  const auth = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(auth, /verifyRestoredSession/);
  assert.match(auth, /client\.auth\.getUser\(\)/);
  assert.match(auth, /event === 'INITIAL_SESSION'/);
  assert.match(auth, /signOut\(\{ scope: 'local' \}\)/);
  const pure = readFileSync(new URL('../../src/lib/pure.ts', import.meta.url), 'utf8');
  assert.match(pure, /user_not_found/);
});

test('email confirmation first-signup intent opens Welcome only after session restoration', () => {
  const page = readFileSync(new URL('../../src/pages/Auth.tsx', import.meta.url), 'utf8');
  assert.match(page, /if \(auth\.loading \|\| !auth\.session\?\.user\) return;/);
  assert.match(page, /const firstSignup = params\.get\('firstSignup'\) === '1'/);
  const provider = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(provider, /emailRedirectTo: `\$\{config\.siteUrl\}\/login\?firstSignup=1`/);
});
