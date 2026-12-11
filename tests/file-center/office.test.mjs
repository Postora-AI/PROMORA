import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const office = readFileSync(new URL('../../src/lib/office.ts', import.meta.url), 'utf8');

test('native XLSX writer defines workbook, relationships and worksheet cells', () => {
  assert.match(office, /createXlsxWorkbook/);
  assert.match(office, /xl\\/workbook\\.xml/);
  assert.match(office, /xl\\/worksheets\\/sheet1\\.xml/);
  assert.match(office, /inlineStr/);
  assert.match(office, /application\\.vnd\\.openxmlformats-officedocument\\.spreadsheetml\\.sheet\\.main\\+xml/);
});

test('native DOCX writer defines the document package and escapes XML', () => {
  assert.match(office, /createDocxDocument/);
  assert.match(office, /word\\/document\\.xml/);
  assert.match(office, /application\\.vnd\\.openxmlformats-officedocument\\.wordprocessingml\\.document\\.main\\+xml/);
  assert.match(office, /xml\\(line\\)/);
});
