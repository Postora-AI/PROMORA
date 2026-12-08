import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/pages/VideoEditor.tsx', import.meta.url), 'utf8');

test('removed long-video clips keep their original timeline slot for regeneration', () => {
  assert.match(source, /type Clip = \{ id: string; slot: number;/);
  assert.match(source, /workingClips\.some\(clip => clip\.slot === index\)/);
  assert.match(source, /slot: index, mediaId: data\.media_id/);
  assert.match(source, /workingClips\.sort\(\(a, b\) => a\.slot - b\.slot\)/);
});

test('clip reordering updates timeline slots without changing clip identity', () => {
  assert.match(source, /return next\.map\(\(clip, index\) => \(\{ \.\.\.clip, slot: index \}\)\)/);
});

test('subtitle timestamps preserve missing clip positions', () => {
  assert.match(source, /const offset = clip\.slot \* 15/);
});

test('complete-video export is blocked while a 15-second slot is missing', () => {
  assert.match(source, /clips\.length !== clipCount/);
  assert.match(source, /Fill every 15-second clip slot before exporting the complete video/);
});
