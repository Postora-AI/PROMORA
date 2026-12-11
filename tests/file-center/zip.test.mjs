import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createZipArchive } from '../../src/lib/zip.ts';

test('creates a readable ZIP archive containing the requested file names and bytes', async () => {
  const archive = await createZipArchive([
    { name: 'report.csv', blob: new Blob(['name,total\nA,12']) },
    { name: 'notes.txt', blob: new Blob(['PROMORA notes']) },
  ]);
  const bytes = new Uint8Array(await archive.arrayBuffer());
  const view = new DataView(bytes.buffer);
  assert.equal(archive.type, 'application/zip');
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 12, true), 2);
  assert.ok(new TextDecoder().decode(bytes).includes('report.csv'));
  assert.ok(new TextDecoder().decode(bytes).includes('notes.txt'));
});

test('rejects empty exports and protects against archive path traversal', async () => {
  await assert.rejects(() => createZipArchive([]), /no files/i);
  const archive = await createZipArchive([{ name: '../private/report.csv', blob: new Blob(['x']) }]);
  assert.ok(new TextDecoder().decode(new Uint8Array(await archive.arrayBuffer())).includes('.._private_report.csv'));
});

test('rejects ZIP batches over the configured memory-safe export limit', async () => {
  const oversized = { size: 501 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) };
  await assert.rejects(() => createZipArchive([{ name: 'large.bin', blob: oversized }]), /500 MB/i);
});
