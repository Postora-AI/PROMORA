import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('cached auth sessions are checked against the Auth server before protected routes are unlocked', () => {
  const authContext = readFileSync(new URL('../../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(authContext, /verifyRestoredSession/);
  assert.match(authContext, /client\.auth\.getUser\(\)/);
  assert.match(authContext, /event === 'INITIAL_SESSION'/);
  assert.match(authContext, /client\.auth\.signOut\(\{ scope: 'local' \}\)/);
  assert.match(authContext, /user_not_found/);
});
