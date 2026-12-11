import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const office = readFileSync(new URL('../../src/lib/office.ts', import.meta.url), 'utf8');

test('native XLSX writer defines workbook, relationships and worksheet cells', () => {
  assert.ok(office.includes('createXlsxWorkbook'));
  assert.ok(office.includes('xl/workbook.xml'));
  assert.ok(office.includes('xl/worksheets/sheet1.xml'));
  assert.ok(office.includes('inlineStr'));
  assert.ok(office.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'));
});

test('native DOCX writer defines the document package and escapes XML', () => {
  assert.ok(office.includes('createDocxDocument'));
  assert.ok(office.includes('word/document.xml'));
  assert.ok(office.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'));
  assert.ok(office.includes('xml(line)'));
});
