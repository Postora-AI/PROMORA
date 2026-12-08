import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeUploadFilename } from '../../server/render-service/input-safety.mjs';

test('multipart uploads use deterministic server-owned filenames', () => {
  assert.equal(safeUploadFilename('clip0'), 'clip0.bin');
  assert.equal(safeUploadFilename('clip11'), 'clip11.bin');
  assert.equal(safeUploadFilename('music'), 'music.bin');
});

test('unknown multipart fields cannot become filesystem paths', () => {
  for (const name of ['../escape', 'clip12', 'clip-1', 'clip0/../../x', '', null, 4]) {
    assert.equal(safeUploadFilename(name), null);
  }
});
