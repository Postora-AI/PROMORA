import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBackup, parseBackup, postsToCsv } from '../../src/lib/importExport.ts';

const [layout, app, previewConfig, page] = await Promise.all([
  readFile(new URL('../../src/components/layouts.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../../src/App.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'),
  readFile(new URL('../../src/pages/ImportExportCenter.tsx', import.meta.url), 'utf8'),
]);

test('workspace sidebar puts exactly one Import & Export directly below Overview', () => {
  const overview = layout.indexOf("{ to: '/app', label: 'Overview'");
  const item = layout.indexOf("{ to: '/app/import-export', label: 'Import & Export'");
  const next = layout.indexOf("{ to: '/app/agent', label: 'AI Agent'");
  assert.ok(overview >= 0 && item > overview && next > item);
  assert.equal(layout.slice(overview, next).match(/label: 'Import & Export'/g)?.length, 1);
  assert.match(layout.slice(overview, next), /ArrowDownUp/);
  for (const label of ['AI Agent', 'Social Accounts', 'Content Studio', 'AI Image Studio', 'Video Studio', 'Content Calendar', 'Analytics', 'Settings']) {
    assert.match(layout, new RegExp(`label: '${label.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}'`));
  }
  assert.match(layout, /<nav className="flex-1 overflow-y-auto p-3 space-y-1"/);
  assert.match(layout, /function AppLayout\(\) \{ return <Shell nav=\{APP_NAV\}/);
});

test('workspace route is protected by the shared RequireAuth/AppLayout and lazy page boundary', () => {
  assert.match(app, /const ImportExportCenter = lazy\(\(\) => import\('\.\/pages\/ImportExportCenter'\)\)/);
  assert.match(app, /<Route path="\/app\/import-export" element=\{lazyEl\(<ImportExportCenter \/>\)\} \/>/);
  assert.match(app, /<Route element=\{<RequireAuth \/>\}>[\s\S]*?<Route element=\{<AppLayout \/>\}>[\s\S]*?\/app\/import-export/);
  assert.match(previewConfig, /"not_found_handling": "single-page-application"/);
  assert.match(page, /Import & Export/);
});

test('backup export includes persisted workspace categories and import rejects malformed data', () => {
  const values = new Map([['promora:posts', '[{"id":"p1"}]'], ['promora:theme', '"dark"']]);
  const bundle = createBackup(key => values.get(key) ?? null, new Date('2026-01-02T03:04:05.000Z'));
  assert.equal(bundle.app, 'PROMORA');
  assert.deepEqual(bundle.data.posts, [{ id: 'p1' }]);
  assert.deepEqual(parseBackup(bundle), bundle.data);
  assert.throws(() => parseBackup({ app: 'other', version: 1, data: {} }), /supported PROMORA backup/);
  assert.throws(() => parseBackup({ app: 'PROMORA', version: 1, data: { posts: {} } }), /Invalid posts/);
});

test('posts CSV quotes cells, escapes embedded quotes, and retains spreadsheet columns', () => {
  const csv = postsToCsv([{ id: '1', title: 'A, "great" post', caption: 'line\none', status: 'draft' }]);
  assert.match(csv, /"id","title","caption"/);
  assert.match(csv, /"A, ""great"" post"/);
  assert.match(csv, /"line\none"/);
});


test('Import & Export clearly discloses browser-local backup and hosted-data limitations', () => {
  assert.match(page, /Backups are generated locally and are never uploaded/);
  assert.match(page, /hosted Supabase workspace export\/import is not available/);
  assert.match(page, /binary files are not included/);
});
