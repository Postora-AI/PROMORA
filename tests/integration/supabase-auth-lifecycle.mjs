// Hosted Supabase Auth lifecycle checks for the isolated PROMORA test project.
// Uses only the public anon/publishable key and dedicated test user A.
// No users, workspaces, or application rows are created or modified.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const required = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_EXPECTED_PROJECT_REF', 'SUPABASE_USER_A_EMAIL', 'SUPABASE_USER_A_PASSWORD'];
const missing = required.filter((key) => !process.env[key]);
const enabled = process.env.SUPABASE_INTEGRATION_TESTS === 'true' && missing.length === 0;

if (enabled) {
  const ref = new URL(process.env.SUPABASE_URL).hostname.split('.')[0];
  if (ref !== process.env.SUPABASE_EXPECTED_PROJECT_REF || ref !== 'nppeoxaamraysxxrgiak') {
    throw new Error('Refusing live Auth lifecycle tests: URL does not match the fixed isolated test project.');
  }
}

function memoryStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem: async (key) => values.has(key) ? values.get(key) : null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async (key) => { values.delete(key); },
  };
}

function makeClient(storage = memoryStorage()) {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage,
      storageKey: 'promora-live-auth-test',
    },
  });
}

async function signedInClient(storage = memoryStorage()) {
  const client = makeClient(storage);
  const { data, error } = await client.auth.signInWithPassword({
    email: process.env.SUPABASE_USER_A_EMAIL,
    password: process.env.SUPABASE_USER_A_PASSWORD,
  });
  assert.ifError(error);
  assert.ok(data.session, 'sign-in must return a hosted Auth session');
  return { client, storage, session: data.session };
}

test('session restore after client reinitialization using shared storage adapter', { skip: !enabled ? `requires isolated Supabase test secrets; missing: ${missing.join(', ')}` : false }, async () => {
  const { session, storage } = await signedInClient();
  const reloadedClient = makeClient(storage);
  const { data, error } = await reloadedClient.auth.getSession();
  assert.ifError(error);
  assert.equal(data.session?.user.id, session.user.id);
  const verified = await reloadedClient.auth.getUser();
  assert.ifError(verified.error);
  assert.equal(verified.data.user.id, session.user.id);
  await reloadedClient.auth.signOut({ scope: 'local' });
});

test('refresh token rotation returns a verifiable hosted session', { skip: !enabled ? `requires isolated Supabase test secrets; missing: ${missing.join(', ')}` : false }, async () => {
  const { client, session } = await signedInClient();
  const { data, error } = await client.auth.refreshSession({ refresh_token: session.refresh_token });
  assert.ifError(error);
  assert.ok(data.session?.access_token);
  assert.equal(data.session.user.id, session.user.id);
  const verified = await client.auth.getUser(data.session.access_token);
  assert.ifError(verified.error);
  assert.equal(verified.data.user.id, session.user.id);
  await client.auth.signOut({ scope: 'local' });
});

test('global logout invalidates the prior refresh token', { skip: !enabled ? `requires isolated Supabase test secrets; missing: ${missing.join(', ')}` : false }, async () => {
  const { client, session } = await signedInClient();
  const oldRefreshToken = session.refresh_token;
  const { error: signOutError } = await client.auth.signOut({ scope: 'global' });
  assert.ifError(signOutError);

  const verifier = makeClient(memoryStorage());
  const { data, error } = await verifier.auth.refreshSession({ refresh_token: oldRefreshToken });
  assert.ok(error, 'a globally revoked refresh token must not create a new session');
  assert.equal(data.session, null);
});
