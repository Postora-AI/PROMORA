import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import Module from 'node:module';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const require = createRequire(import.meta.url);
const mocks = {};
globalThis.__fileLibraryMocks = mocks;
const mockExports = {
  auth: ['useAuth'], store: ['useStore'], fileCenter: ['deleteCenterFile', 'getCenterBlob', 'listCenterFiles', 'saveCenterFile', 'updateCenterFile', 'validateCenterFile', 'recordDownload'],
  dropbox: ['beginDropboxOAuth', 'completeDropboxOAuth', 'restoreDropboxConnection', 'disconnectDropboxConnection', 'downloadDropboxFile', 'getDropboxAppKey', 'getDropboxRedirectUri', 'listDropboxFiles', 'uploadDropboxFile'],
};
const result = await build({
  entryPoints: ['src/components/FileLibrary.tsx'], bundle: true, write: false, platform: 'node', format: 'cjs',
  external: ['react', 'react/jsx-runtime', 'react-router-dom', 'lucide-react'],
  plugins: [{ name: 'mock-file-library-dependencies', setup(builder) {
    builder.onResolve({ filter: /^\.\.\/lib\/(auth|store|fileCenter|dropbox)$/ }, args => ({ path: args.path.split('/').pop(), namespace: 'mock' }));
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: mockExports[args.path].map(name => `export const ${name} = (...args) => globalThis.__fileLibraryMocks.${name}(...args);`).join('\n'), loader: 'js' }));
  } }],
});
const componentModule = new Module(process.cwd() + '/file-library-test.cjs');
componentModule.filename = process.cwd() + '/file-library-test.cjs';
componentModule.paths = Module._nodeModulePaths(process.cwd());
componentModule.require = require;
componentModule._compile(result.outputFiles[0].text, componentModule.filename);
const FileLibrary = componentModule.exports.default;
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const file = (owner, name) => ({ id: `${owner}-id`, ownerKey: owner, name, mimeType: 'text/plain', size: 5, kind: 'document', createdAt: '2026-01-01T00:00:00.000Z', textContent: 'hello', notes: '' });
const contents = tree => JSON.stringify(tree.toJSON());
function setup() {
  let user = 'A';
  Object.assign(mocks, {
    useAuth: () => ({ user: user ? { id: user } : null, loading: false }), useStore: () => ({ toast: () => {} }),
    listCenterFiles: async () => [], getDropboxAppKey: () => 'key', getDropboxRedirectUri: () => 'https://preview.test/app/import-export',
    completeDropboxOAuth: async () => null, restoreDropboxConnection: async () => ({ connected: false }),
    getCenterBlob: async () => null, validateCenterFile: () => {},
  });
  return { switchUser: value => { user = value; } };
}

test('late User A file and Dropbox initialization never appear in User B UI', async () => {
  const { switchUser } = setup();
  const aFiles = deferred(), aStatus = deferred();
  const calls = [];
  mocks.listCenterFiles = owner => owner === 'A' ? aFiles.promise : Promise.resolve([file('B', 'B-report.txt')]);
  mocks.restoreDropboxConnection = (_key, owner) => { calls.push(owner); return owner === 'A' ? aStatus.promise : Promise.resolve({ connected: false }); };
  let renderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(FileLibrary)); });
  await act(async () => { switchUser('B'); renderer.update(React.createElement(FileLibrary)); });
  assert.match(contents(renderer), /B-report\.txt/);
  await act(async () => { aFiles.resolve([file('A', 'A-secret.txt')]); aStatus.resolve({ connected: true, accessToken: 'A-token' }); });
  const view = contents(renderer);
  assert.match(view, /B-report\.txt/);
  assert.doesNotMatch(view, /A-secret|A-token|Dropbox connected|Dropbox connection restored/);
  assert.deepEqual(calls, ['A', 'B']);
  await act(async () => renderer.unmount());
});

test('switching clears already-connected state and ignores late Dropbox browsing results', async () => {
  const { switchUser } = setup();
  const browse = deferred(), bStatus = deferred();
  mocks.listCenterFiles = async owner => [file(owner, `${owner}-report.txt`)];
  mocks.restoreDropboxConnection = async (_key, owner) => owner === 'A' ? { connected: true, accessToken: 'A-token' } : bStatus.promise;
  mocks.listDropboxFiles = () => browse.promise;
  let renderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(FileLibrary)); });
  assert.match(contents(renderer), /Dropbox connected/);
  const load = renderer.root.findAllByType('button').find(button => button.children.some(child => typeof child === 'string' && child.includes('Load Dropbox files')));
  await act(async () => { load.props.onClick(); });
  await act(async () => { switchUser('B'); renderer.update(React.createElement(FileLibrary)); });
  assert.doesNotMatch(contents(renderer), /A-report|Dropbox connected|Dropbox connection restored/);
  await act(async () => { browse.resolve([{ id: 'a-cloud', name: 'A-private-cloud.txt', size: 4 }]); bStatus.resolve({ connected: false }); });
  assert.match(contents(renderer), /B-report\.txt/);
  assert.doesNotMatch(contents(renderer), /A-private|A-report|Dropbox connected/);
  await act(async () => renderer.unmount());
});

test('returning to User A creates a new scope and ignores an earlier A request', async () => {
  const { switchUser } = setup();
  const oldA = deferred(); let aCalls = 0;
  mocks.listCenterFiles = owner => owner === 'A' && ++aCalls === 1 ? oldA.promise : Promise.resolve([file(owner, `${owner}-current.txt`)]);
  let renderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(FileLibrary)); });
  await act(async () => { switchUser('B'); renderer.update(React.createElement(FileLibrary)); });
  await act(async () => { switchUser('A'); renderer.update(React.createElement(FileLibrary)); });
  await act(async () => { oldA.resolve([file('A', 'A-stale.txt')]); });
  assert.match(contents(renderer), /A-current\.txt/);
  assert.doesNotMatch(contents(renderer), /A-stale/);
  await act(async () => renderer.unmount());
});

test('a pending User A upload cannot continue using User B connection', async () => {
  const { switchUser } = setup();
  const blob = deferred(); let uploads = 0, statusCalls = [];
  mocks.listCenterFiles = async owner => [file(owner, `${owner}-report.txt`)];
  mocks.restoreDropboxConnection = async (_key, owner) => { statusCalls.push(owner); return { connected: true, accessToken: `${owner}-token` }; };
  mocks.getCenterBlob = () => blob.promise;
  mocks.uploadDropboxFile = async () => { uploads++; return '/uploaded'; };
  let renderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(FileLibrary)); });
  const save = renderer.root.findAllByType('button').find(button => button.children.some(child => typeof child === 'string' && child.includes('Save selected file')));
  assert.ok(save);
  await act(async () => { save.props.onClick(); });
  await act(async () => { switchUser('B'); renderer.update(React.createElement(FileLibrary)); });
  await act(async () => { blob.resolve(new Blob(['private A'])); });
  assert.equal(uploads, 0);
  assert.deepEqual(statusCalls, ['A', 'B']);
  assert.doesNotMatch(contents(renderer), /A-report|Saved to Dropbox/);
  await act(async () => renderer.unmount());
});
