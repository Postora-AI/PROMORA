import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSubtitleCues,
  clearExportFrameIfUnavailable,
  getMissingClipSlots,
  reorderClipSlots,
  shouldDrawExportFrame,
} from '../src/lib/video-editor-timeline.ts';

test('removed middle clip keeps its timeline position available for regeneration', () => {
  const clips = [{ slot: 0 }, { slot: 2 }, { slot: 3 }];
  assert.deepEqual(getMissingClipSlots(clips, 4), [1]);
});

test('missing-slot calculation ignores invalid and out-of-range slot values', () => {
  const clips = [{ slot: 0 }, { slot: 1.5 }, { slot: -1 }, { slot: 8 }];
  assert.deepEqual(getMissingClipSlots(clips, 3), [1, 2]);
});

test('clip reordering preserves clip identity and rewrites contiguous timeline slots', () => {
  const clips = [{ id: 'a', slot: 0 }, { id: 'b', slot: 1 }, { id: 'c', slot: 2 }];
  const reordered = reorderClipSlots(clips, 0, 2);
  assert.deepEqual(reordered, [
    { id: 'c', slot: 0 },
    { id: 'b', slot: 1 },
    { id: 'a', slot: 2 },
  ]);
  assert.deepEqual(clips.map(clip => clip.id), ['a', 'b', 'c']);
});

test('subtitle timestamps include each clip timeline offset and sort chronologically', () => {
  const cues = buildSubtitleCues([
    { slot: 2, caption: 'Closing', captionStartSeconds: 1, captionEndSeconds: 3 },
    { slot: 0, caption: 'Opening', captionStartSeconds: 0, captionEndSeconds: 2 },
  ]);
  assert.deepEqual(cues, [
    { start: 0, end: 2, text: 'Opening' },
    { start: 31, end: 33, text: 'Closing' },
  ]);
});

test('subtitle builder rejects empty, negative, out-of-clip and non-finite timings', () => {
  const cues = buildSubtitleCues([
    { slot: 0, caption: '   ', captionStartSeconds: 0, captionEndSeconds: 1 },
    { slot: 1, caption: 'Negative', captionStartSeconds: -1, captionEndSeconds: 1 },
    { slot: 2, caption: 'Too long', captionStartSeconds: 1, captionEndSeconds: 16 },
    { slot: 3, caption: 'Reversed', captionStartSeconds: 5, captionEndSeconds: 4 },
    { slot: 4, caption: 'Valid', captionStartSeconds: 0, captionEndSeconds: 1 },
  ]);
  assert.deepEqual(cues, [{ start: 60, end: 61, text: 'Valid' }]);
});

test('video export ignores stale or not-yet-ready frames between clip sources', () => {
  assert.equal(shouldDrawExportFrame(false, 4), false);
  assert.equal(shouldDrawExportFrame(true, 0), false);
  assert.equal(shouldDrawExportFrame(true, 1), false);
  assert.equal(shouldDrawExportFrame(true, 2), true);
  assert.equal(shouldDrawExportFrame(true, 4), true);
  assert.equal(shouldDrawExportFrame(true, Number.NaN), false);
});

test('export canvas clears stale pixels while a clip is inactive or not ready', () => {
  const cleared = [];
  const context = { clearRect: (...args) => cleared.push(args) };
  assert.equal(clearExportFrameIfUnavailable(context, false, 4, 1280, 720), true);
  assert.equal(clearExportFrameIfUnavailable(context, true, 1, 1280, 720), true);
  assert.equal(clearExportFrameIfUnavailable(context, true, 2, 1280, 720), false);
  assert.deepEqual(cleared, [
    [0, 0, 1280, 720],
    [0, 0, 1280, 720],
  ]);
});
