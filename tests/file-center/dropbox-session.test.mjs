import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';

let session, sent;
globalThis.__dropboxSessionMock = {
  auth: { getSession: async () => ({ data: { session }, error: null }) },
  functions: { invoke: async (_name, options) => { sent = options; return { data: { connected: true, access_token: 'short-lived' }, error: null }; } },
};
const bundle = await build({ entryPoints: ['src/lib/dropbox.ts'], bundle: true, write: false, platform: 'node', format: 'cjs',
  define: { 'import.meta.env': '{}' }, plugins: [{ name: 'mock-supabase', setup(builder) {
    builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'supabase', namespace: 'mock' }));
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const supabase = globalThis.__dropboxSessionMock;', loader: 'js' }));
  } }],
});
const mod = new Module(process.cwd() + '/dropbox-session-test.cjs');
mod.filename = process.cwd() + '/dropbox-session-test.cjs';
mod.paths = Module._nodeModulePaths(process.cwd());
mod._compile(bundle.outputFiles[0].text, mod.filename);

test('Dropbox rejects a different current session and pins requests to the verified owner token', async () => {
  session = { user: { id: 'B' }, access_token: 'B-jwt' }; sent = null;
  await assert.rejects(mod.exports.restoreDropboxConnection('key', 'A', () => true), /Account changed/);
  assert.equal(sent, null);
  session = { user: { id: 'A' }, access_token: 'A-jwt' };
  await mod.exports.restoreDropboxConnection('key', 'A', () => true);
  assert.equal(sent.headers.Authorization, 'Bearer A-jwt');
  sent = null;
  await assert.rejects(mod.exports.disconnectDropboxConnection('key', 'A', () => false), /Account changed/);
  assert.equal(sent, null);
});
