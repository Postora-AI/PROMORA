import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCenterFile, saveCenterFile, listCenterFiles, getCenterBlob, updateCenterFile, deleteCenterFile, recordDownload } from '../../src/lib/fileCenter.ts';

test('validates file type, nonempty files and size limit', () => {
  validateCenterFile({ name: 'report.XLSX', size: 1 });
  assert.throws(() => validateCenterFile({ name: 'script.html', size: 1 }), /Unsupported/);
  assert.throws(() => validateCenterFile({ name: 'empty.txt', size: 0 }), /empty/);
  assert.throws(() => validateCenterFile({ name: 'large.mp4', size: 101 * 1024 * 1024 }), /100 MB/);
});
test('IndexedDB CRUD scopes records to owner, detects duplicates and records history', async () => {
  const file = new File(['hello'], 'report.txt', { type: 'text/plain' });
  const saved = await saveCenterFile('user-a', file, 'hello');
  assert.equal((await listCenterFiles('user-a')).length, 1);
  assert.deepEqual(await listCenterFiles('user-b'), []);
  assert.equal(await getCenterBlob('user-b', saved.id), null);
  await updateCenterFile('user-b', saved.id, { notes: 'attack' });
  await deleteCenterFile('user-b', saved.id);
  assert.equal((await listCenterFiles('user-a'))[0].notes, '');
  assert.equal(await (await getCenterBlob('user-a', saved.id)).text(), 'hello');
  await assert.rejects(saveCenterFile('user-a', file, 'hello'), /duplicate/);
  await saveCenterFile('user-b', file, 'hello');
  await recordDownload('user-b', saved.id);
  await recordDownload('user-a', saved.id);
  assert.equal((await listCenterFiles('user-a'))[0].downloads.length, 1);
  await deleteCenterFile('user-a', saved.id);
  assert.deepEqual(await listCenterFiles('user-a'), []);
});
