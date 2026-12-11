import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocxDocument, createXlsxWorkbook } from '../../src/lib/office.ts';

const readZipText = async blob => new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()));

test('creates a native XLSX package with worksheet cells and safe inline text', async () => {
  const workbook = await createXlsxWorkbook([['Campaign', 'Reach', 'Formula-like text'], ['Spring', '42', '=1+1']]);
  const content = await readZipText(workbook);
  assert.equal(workbook.type, 'application/zip');
  assert.ok(content.includes('[Content_Types].xml'));
  assert.ok(content.includes('xl/workbook.xml'));
  assert.ok(content.includes('xl/worksheets/sheet1.xml'));
  assert.ok(content.includes('<v>42</v>'));
  assert.ok(content.includes('<t xml:space="preserve">=1+1</t>'));
});

test('creates a native DOCX package and escapes XML in the document body', async () => {
  const document = await createDocxDocument('First line\nA & B < C', 'Summary');
  const content = await readZipText(document);
  assert.ok(content.includes('[Content_Types].xml'));
  assert.ok(content.includes('word/document.xml'));
  assert.ok(content.includes('First line'));
  assert.ok(content.includes('A &amp; B &lt; C'));
});
