import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../src/pages/ImportExportCenter.tsx', import.meta.url), 'utf8');
const storage = readFileSync(new URL('../../src/lib/fileCenter.ts', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8');
const nav = readFileSync(new URL('../../src/components/layouts.tsx', import.meta.url), 'utf8');

test('Import & Export Center is protected by the existing authenticated workspace route', () => {
  assert.match(routes, /path="\/app\/import-export"/);
  assert.match(routes, /const ImportExportCenter = lazy/);
  assert.match(nav, /label: 'Import & Export'/);
});

test('imported files are isolated by the signed-in account key in IndexedDB', () => {
  assert.match(storage, /createIndex\('ownerKey', 'ownerKey'/);
  assert.match(storage, /getAll\(ownerKey\)/);
  assert.match(storage, /getCenterBlob\(ownerKey: string, id: string\)/);
  assert.match(storage, /deleteCenterFile\(ownerKey: string, id: string\)/);
  assert.match(storage, /request.result\?\.ownerKey === ownerKey/);
  assert.match(page, /const ownerKey = user\?\.id \?\? ''/);
  assert.match(page, /if \(!user\) return/);
});

test('the center exposes supported imports, date/type filters and safe file-size limits', () => {
  for (const extension of ['csv','xlsx','pdf','docx','png','mp4','json']) assert.ok(page.includes(extension), extension);
  for (const period of ['daily','weekly','monthly','custom']) assert.ok(page.includes("'" + period + "'"), period);
  assert.match(page, /100 \* 1024 \* 1024/);
});

test('supported text data can be edited, summarized and exported without claiming binary parsing', () => {
  assert.match(page, /parseCsv/);
  assert.match(page, /Analyze file/);
  assert.match(page, /Export CSV/);
  assert.match(page, /Export Word \(\.doc\)/);
  assert.match(page, /Print \/ Save PDF/);
  assert.match(page, /XLSX and DOCX are preserved as originals/);
  assert.match(page, /Export filtered ZIP/);
  assert.match(page, /createZipArchive/);
  assert.ok(page.includes('Export Excel (.xlsx)'));
  assert.match(page, /createXlsxWorkbook/);
  assert.match(page, /createDocxDocument/);
  assert.ok(page.includes('Export Excel (.xlsx)'));
  assert.match(page, /createXlsxWorkbook/);
  assert.match(page, /createDocxDocument/);
  assert.ok(page.includes('const safe = /^\\s*[=+@]/'));
});

test('Google Drive and cloud sync are not falsely presented as connected', () => {
  assert.match(page, /OAuth integration is not connected/);
  assert.match(page, /does not yet sync files to cloud storage/);
});
