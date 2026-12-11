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

test('XLSX and DOCX generated packages round-trip content and XML escaping', async () => {
  const { build } = await import('esbuild');
  const result = await build({ entryPoints: ['src/lib/office.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const mod = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
  async function entries(blob) {
    const buffer = Buffer.from(await blob.arrayBuffer());
    const output = new Map();
    let pos = 0;
    while (buffer.readUInt32LE(pos) === 0x04034b50) {
      const size = buffer.readUInt32LE(pos + 18), nameLen = buffer.readUInt16LE(pos + 26), extra = buffer.readUInt16LE(pos + 28);
      const name = buffer.subarray(pos + 30, pos + 30 + nameLen).toString();
      const start = pos + 30 + nameLen + extra;
      output.set(name, buffer.subarray(start, start + size).toString());
      pos = start + size;
    }
    return output;
  }
  const sheet = await entries(await mod.createXlsxWorkbook([['name', 'total'], ['A&B', '12']]));
  assert.match(sheet.get('xl/worksheets/sheet1.xml'), /A&amp;B/);
  assert.match(sheet.get('xl/worksheets/sheet1.xml'), /<v>12<\/v>/);
  const document = await entries(await mod.createDocxDocument('hello <world>', 'Title'));
  assert.match(document.get('word/document.xml'), /hello &lt;world&gt;/);
});
