import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [engine, editor, media] = await Promise.all([
  readFile(new URL('../../src/lib/mediaEngine.ts', import.meta.url), 'utf8'),
  readFile(new URL('../../src/pages/VideoEditor.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../../src/lib/media.ts', import.meta.url), 'utf8'),
]);

test('Video Studio sends the live Edge Function contract', () => {
  assert.match(engine, /request_id:\s*clip\.idempotencyKey/);
  assert.match(engine, /duration_seconds:\s*durationSeconds/);
  const generation = engine.slice(engine.indexOf('export async function generateClipRemote'), engine.indexOf('function blobToDataUrl'));
  assert.doesNotMatch(generation, /client_request_id:\s*clip\.idempotencyKey/);
  assert.doesNotMatch(generation, /duration_sec:\s*15/);
});

test('Video Studio supports 10/15 second Shorts and 60–90 second multi-clip projects', () => {
  assert.match(media, /PROJECT_DURATIONS = \[10, 15, 60, 75, 90\]/);
  assert.match(editor, /durationSeconds: clip\.sourceDuration/);
  assert.match(editor, /d <= 15 \? d \+ 's · Short'/);
});

test('Video Studio limits provider aspect ratios to supported values', () => {
  assert.ok(editor.includes('9:16 · Portrait / Shorts'));
  assert.ok(editor.includes('16:9 · Landscape'));
  assert.doesNotMatch(editor, /ASPECT_RATIOS\.map/);
});
