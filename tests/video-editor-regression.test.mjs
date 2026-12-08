import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSubtitleCues,
  buildSrtDocument,
  formatSrtTimestamp,
  clearExportFrameIfUnavailable,
  getMissingClipSlots,
  removeClipAt,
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

test('SRT timestamps preserve millisecond rounding and durations beyond one hour', () => {
  assert.equal(formatSrtTimestamp(1.2346), '00:00:01,235');
  assert.equal(formatSrtTimestamp(3661.007), '01:01:01,007');
  assert.equal(formatSrtTimestamp(-2), '00:00:00,000');
  assert.equal(formatSrtTimestamp(Number.NaN), '00:00:00,000');
});

test('SRT document numbers cues and normalizes multiline caption text', () => {
  assert.equal(
    buildSrtDocument([
      { start: 0, end: 1.5, text: 'First line\nSecond line' },
      { start: 61, end: 62, text: 'Next cue' },
    ]),
    '1\r\n00:00:00,000 --> 00:00:01,500\r\nFirst line Second line\r\n\r\n' +
      '2\r\n00:01:01,000 --> 00:01:02,000\r\nNext cue\r\n',
  );
});


test('removing a middle clip preserves the other clip identities and leaves its slot for regeneration', () => {
  const clips = [
    { id: 'first', slot: 0 },
    { id: 'removed', slot: 1 },
    { id: 'last', slot: 2 },
  ];
  const result = removeClipAt(clips, 1);
  assert.deepEqual(result.clips, [
    { id: 'first', slot: 0 },
    { id: 'last', slot: 2 },
  ]);
  assert.equal(result.activeIndex, 1);
  assert.deepEqual(getMissingClipSlots(result.clips, 3), [1]);
  assert.deepEqual(clips.map(clip => clip.id), ['first', 'removed', 'last']);
});

test('removing the last or only clip selects a valid remaining index', () => {
  assert.deepEqual(removeClipAt([{ id: 'a', slot: 0 }, { id: 'b', slot: 1 }], 1), {
    clips: [{ id: 'a', slot: 0 }],
    activeIndex: 0,
  });
  assert.deepEqual(removeClipAt([{ id: 'only', slot: 0 }], 0), {
    clips: [],
    activeIndex: 0,
  });
});

test('invalid clip removal leaves clip identities and order unchanged', () => {
  const clips = [{ id: 'a', slot: 0 }, { id: 'b', slot: 1 }];
  assert.deepEqual(removeClipAt(clips, -1), { clips, activeIndex: 0 });
  assert.deepEqual(removeClipAt(clips, 4), { clips, activeIndex: 1 });
  assert.deepEqual(removeClipAt(clips, Number.NaN), { clips, activeIndex: 0 });
  assert.deepEqual(removeClipAt(clips, 0.5), { clips, activeIndex: 0 });
});
