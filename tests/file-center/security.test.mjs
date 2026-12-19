import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const client = readFileSync(new URL('../../src/lib/dropbox.ts', import.meta.url), 'utf8');
const server = readFileSync(new URL('../../supabase/functions/dropbox-connection/handler.mjs', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../../supabase/migrations/20261219225000_dropbox_vault.sql', import.meta.url), 'utf8');
test('OAuth code exchange and refresh token handling remain server-side', () => {
  assert.doesNotMatch(client, /refresh_token|refreshToken|oauth2\/token|APP_SECRET/);
  assert.match(client, /pending\.state !== params\.get\('state'\)/);
  assert.match(client, /pending\.userId !== data\.user\?\.id/);
  assert.match(server, /grant_type: 'authorization_code'/);
  assert.match(server, /grant_type: 'refresh_token'/);
  assert.doesNotMatch(server, /return reply\([^\n]*refresh_token/);
});
test('all operations authenticate and derive Vault identity from signed-in user', () => {
  assert.ok(server.indexOf('await core.requireUser(req)') < server.indexOf("body.action === 'disconnect'"));
  assert.match(server, /p_user_id: user\.id/g);
  assert.doesNotMatch(server, /p_user_id: body/);
  assert.match(migration, /revoke all on function public\.get_dropbox_refresh_token\(uuid\) from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.get_dropbox_refresh_token\(uuid\) to service_role/);
});

test('handler rejects unauthorized calls before touching Vault and scopes exchange to the authenticated user', async () => {
  const { createDropboxHandler } = await import('../../supabase/functions/dropbox-connection/handler.mjs');
  class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
  let calls = [];
  const base = {
    HttpError, corsHeaders: {}, env: key => ({ DROPBOX_APP_KEY: 'key', DROPBOX_APP_SECRET: 'secret', DROPBOX_REDIRECT_URI: 'https://preview.example/app/import-export' })[key],
    requireEnv: () => {}, serviceClient: () => ({ rpc: async (name, args) => { calls.push({name,args}); return { data: [], error: null }; } }),
    requireUser: async () => { throw new HttpError(401, 'Unauthorized'); },
  };
  const request = body => new Request('https://service.test/', { method: 'POST', body: JSON.stringify(body) });
  let handler = createDropboxHandler(base, async () => { throw new Error('unexpected'); });
  assert.equal((await handler(request({ action: 'status', user_id: 'victim' }))).status, 401);
  assert.equal(calls.length, 0);
  const provider = async (_url, opts) => {
    assert.equal(opts.body.get('redirect_uri'), 'https://preview.example/app/import-export');
    return new Response(JSON.stringify({ access_token: 'short-lived', refresh_token: 'server-only-refresh-token-value', expires_in: 100 }));
  };
  handler = createDropboxHandler({ ...base, requireUser: async () => ({ user: { id: 'actual-user' } }) }, provider);
  const response = await handler(request({ action: 'exchange', code: 'auth-code', verifier: 'v'.repeat(43), user_id: 'victim' }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.access_token, 'short-lived');
  assert.equal(payload.refresh_token, undefined);
  assert.equal(calls[0].args.p_user_id, 'actual-user');
  assert.equal(calls[0].args.p_refresh_token, 'server-only-refresh-token-value');
});
