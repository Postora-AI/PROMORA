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

import { isDefinitelyInvalidRestoredUser } from '../../src/lib/pure.ts';

test('only explicit invalid credentials are rejected; incomplete and transient Auth responses preserve sessions', () => {
  const base = { errorStatus: null, errorCode: null, returnedUserId: null, expectedUserId: 'user-a' };
  assert.equal(isDefinitelyInvalidRestoredUser(base), false);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, returnedUserId: 'user-b' }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, returnedUserId: 'user-a' }), false);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorStatus: 401 }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorStatus: 404 }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorCode: 'user_not_found' }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorCode: 'session_not_found' }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorCode: 'invalid_token' }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorStatus: 403, errorCode: 'bad_jwt' }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorStatus: 400, errorCode: 'refresh_token_not_found' }), true);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorStatus: 500, errorCode: 'server_error' }), false);
  assert.equal(isDefinitelyInvalidRestoredUser({ ...base, errorStatus: 0, errorCode: 'network_error' }), false);
});
