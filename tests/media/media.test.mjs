// PROMORA media/editor + credit logic tests — pure functions, Node test runner.
// Run: npm run test:media
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ASPECT_RATIOS, PROJECT_DURATIONS, createProject, clipCountForDuration, effectiveClipDuration, plannedDuration,
  clampTrim, reorderClips, deleteClip, runSequentialGeneration, captionAtTime,
  formatTimestamp, captionsToSRT, captionsToVTT, buildFilter, parseAspect, aspectDims,
  validateMediaFile, applyCreditDelta, spendCredits, validateAdminAdjustment, defaultEditorSettings,
  addClip, shiftCuesForTrim, shiftCuesAfterDelete, idempotencyKey, isLegacyWorkspaceMediaKey,
  shouldUpdateImagePreview, inactiveVideoClipIds,
} from '../../src/lib/media.ts';

test('AI generation idempotency keys are UUIDs accepted by request_id columns', () => {
  const key = idempotencyKey('clip');
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(key, idempotencyKey('clip'));
});

test('all required aspect ratios are selectable', () => {
  const labels = ASPECT_RATIOS.map((r) => r.label);
  for (const required of ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']) {
    assert.ok(labels.includes(required), `missing ${required}`);
  }
  assert.equal(ASPECT_RATIOS.length, 10);
});

test('60/75/90s projects create 4/5/6 sequential 15s clips', () => {
  assert.equal(clipCountForDuration(60), 4);
  assert.equal(clipCountForDuration(75), 5);
  assert.equal(clipCountForDuration(90), 6);
  const p = createProject('Launch film', 75, '9:16');
  assert.equal(p.clips.length, 5);
  assert.ok(p.clips.every((c) => c.sourceDuration === 15 && c.status === 'pending'));
  assert.equal(plannedDuration(p.clips), 75);
});

test('10s and 15s Shorts use a single 15s source clip with exact timeline trim', () => {
  assert.deepEqual(PROJECT_DURATIONS, [10, 15, 60, 75, 90]);
  assert.equal(clipCountForDuration(10), 1);
  assert.equal(clipCountForDuration(15), 1);
  const tenSecond = createProject('Short', 10, '9:16');
  assert.equal(tenSecond.clips.length, 1);
  assert.equal(tenSecond.clips[0].sourceDuration, 15);
  assert.equal(tenSecond.clips[0].trimEnd, 10);
  assert.equal(plannedDuration(tenSecond.clips), 10);
  const fifteenSecond = createProject('Short', 15, '9:16');
  assert.equal(fifteenSecond.clips.length, 1);
  assert.equal(plannedDuration(fifteenSecond.clips), 15);
});

test('trim clamps to source bounds with minimum span', () => {
  assert.deepEqual(clampTrim(15, -5, 99), { trimStart: 0, trimEnd: 15 });
  assert.deepEqual(clampTrim(15, 14.99, 15), { trimStart: 14.9, trimEnd: 15 });
  const c = { sourceDuration: 15, trimStart: 3, trimEnd: 10 };
  assert.equal(effectiveClipDuration(c), 7);
});

test('reorder and delete keep labels sequential', () => {
  const p = createProject('X', 60, '1:1');
  const reordered = reorderClips(p.clips, 0, 2);
  assert.equal(reordered[2].id, p.clips[0].id);
  assert.deepEqual(reordered.map((c) => c.label), ['Clip 1', 'Clip 2', 'Clip 3', 'Clip 4']);
  const afterDelete = deleteClip(p.clips, p.clips[1].id);
  assert.equal(afterDelete.length, 3);
  assert.deepEqual(afterDelete.map((c) => c.label), ['Clip 1', 'Clip 2', 'Clip 3']);
  assert.equal(reorderClips(p.clips, 0, 99), p.clips);
});

test('sequential generation preserves completed clips on failure and resumes', async () => {
  const p = createProject('Seq', 60, '9:16');
  let calls = 0;
  const flaky = async (clip) => {
    calls++;
    if (calls === 3) throw new Error('provider timeout');
    return { ...clip, srcUrl: `https://cdn.example/${clip.id}.mp4` };
  };
  const first = await runSequentialGeneration(p.clips, flaky);
  assert.equal(first.failedId, p.clips[2].id);
  assert.equal(first.clips[0].status, 'ready');
  assert.equal(first.clips[1].status, 'ready');
  assert.equal(first.clips[2].status, 'failed');
  assert.equal(first.clips[3].status, 'pending');
  // Resume: ready clips are skipped, remaining generation completes.
  const ok = async (clip) => ({ ...clip, srcUrl: `https://cdn.example/${clip.id}.mp4` });
  const second = await runSequentialGeneration(first.clips, ok);
  assert.equal(second.failedId, null);
  assert.ok(second.clips.every((c) => c.status === 'ready' && c.srcUrl));
});

test('captionAtTime honors start-inclusive / end-exclusive boundaries', () => {
  const cues = [
    { id: '1', start: 0, end: 2, text: 'Hello' },
    { id: '2', start: 2, end: 4.5, text: 'World' },
  ];
  assert.equal(captionAtTime(cues, 0)?.text, 'Hello');
  assert.equal(captionAtTime(cues, 1.99)?.text, 'Hello');
  assert.equal(captionAtTime(cues, 2)?.text, 'World');
  assert.equal(captionAtTime(cues, 4.5), null);
  assert.equal(captionAtTime(cues, 99), null);
});

test('SRT/VTT export formats are exact and sorted', () => {
  const cues = [
    { id: 'b', start: 2.5, end: 4, text: 'Second line' },
    { id: 'a', start: 0, end: 2, text: 'First line' },
  ];
  assert.equal(
    captionsToSRT(cues),
    '1\n00:00:00,000 --> 00:00:02,000\nFirst line\n\n2\n00:00:02,500 --> 00:00:04,000\nSecond line\n',
  );
  assert.equal(
    captionsToVTT(cues),
    'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nFirst line\n\n00:00:02.500 --> 00:00:04.000\nSecond line\n',
  );
  assert.equal(formatTimestamp(3661.234, '.'), '01:01:01.234');
  assert.equal(formatTimestamp(-5, ','), '00:00:00,000');
});

test('filter builder combines preset + adjustments, neutral = empty', () => {
  const s = defaultEditorSettings();
  assert.equal(buildFilter(s), '');
  const custom = { ...s, filterPreset: 'Cinematic', brightness: 1.2, contrast: 1, saturation: 1.3 };
  assert.equal(buildFilter(custom), 'sepia(.22) contrast(1.12) brightness(1.2) saturate(1.3)');
});

test('aspect parsing and render dims produce even encoder-safe sizes', () => {
  assert.deepEqual(parseAspect('9:16'), { w: 9, h: 16 });
  assert.equal(parseAspect('bogus'), null);
  assert.equal(parseAspect('0:16'), null);
  assert.deepEqual(aspectDims('9:16', 1080), { w: 608, h: 1080 });
  assert.deepEqual(aspectDims('16:9', 720), { w: 1280, h: 720 });
  assert.deepEqual(aspectDims('1:1', 720), { w: 720, h: 720 });
});

test('legacy workspace media keys are recognized only for known old folders and safe filenames', () => {
  const workspace = '11111111-1111-4111-8111-111111111111';
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/images/1700000000000-photo.png`, workspace), true);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/clips/1700000000000-clip.mp4`, workspace), true);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/exports/final-video.mp4`, workspace), true);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/music/background-music`, workspace), true);
  assert.equal(isLegacyWorkspaceMediaKey(`other-workspace/images/photo.png`, workspace), false);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/unknown/photo.png`, workspace), false);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/images/nested/photo.png`, workspace), false);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/images/../private.png`, workspace), false);
  assert.equal(isLegacyWorkspaceMediaKey(`${workspace}/images/file name.png`, workspace), false);
  assert.equal(isLegacyWorkspaceMediaKey(null, workspace), false);
});

test('mixed-media helpers refresh still-image previews and identify inactive videos', () => {
  assert.equal(shouldUpdateImagePreview('clip-1', 'blob:old', 'clip-1', 'blob:new'), true);
  assert.equal(shouldUpdateImagePreview('clip-1', 'blob:old', 'clip-1', 'blob:old'), false);
  assert.equal(shouldUpdateImagePreview('clip-1', 'blob:old', 'clip-2', 'blob:old'), true);
  const clips = [
    { id: 'video-1', mediaType: 'video' },
    { id: 'image-1', mediaType: 'image' },
    { id: 'video-2' },
  ];
  assert.deepEqual(inactiveVideoClipIds(clips, 'image-1'), ['video-1', 'video-2']);
  assert.deepEqual(inactiveVideoClipIds(clips, 'video-1'), ['video-2']);
});

test('media file validation enforces MIME family and size caps', () => {
  assert.equal(validateMediaFile({ name: 'a.mp4', type: 'video/mp4', size: 1024 }, 'video').ok, true);
  assert.equal(validateMediaFile({ name: 'a.txt', type: 'text/plain', size: 1024 }, 'video').ok, false);
  assert.equal(validateMediaFile({ name: 'big.mov', type: 'video/quicktime', size: 201 * 1024 * 1024 }, 'video').ok, false);
  assert.equal(validateMediaFile({ name: 'x.svg', type: 'image/svg+xml', size: 100 }, 'image').ok, false);
  assert.equal(validateMediaFile({ name: 'x.gif', type: 'image/gif', size: 100 }, 'image').ok, false);
  assert.equal(validateMediaFile({ name: 'x.avif', type: 'image/avif', size: 100 }, 'image').ok, false);
  assert.equal(validateMediaFile({ name: 'p.png', type: 'image/png', size: 100 }, 'image').ok, true);
  assert.equal(validateMediaFile({ name: 'p.jpg', type: 'image/jpeg', size: 100 }, 'image').ok, true);
  assert.equal(validateMediaFile({ name: 'p.webp', type: 'image/webp', size: 100 }, 'image').ok, true);
  assert.equal(validateMediaFile({ name: 'empty.mp3', type: 'audio/mpeg', size: 0 }, 'audio').ok, false);
});

test('credit helpers: floor at zero, insufficient spend, admin validation', () => {
  assert.deepEqual(applyCreditDelta(100, -30), { ok: true, newBalance: 70 });
  const neg = applyCreditDelta(100, -101);
  assert.equal(neg.ok, false);
  assert.equal(neg.newBalance, 100);
  assert.equal(spendCredits(50, 50).ok, true);
  assert.equal(spendCredits(50, 51).ok, false);
  assert.equal(spendCredits(50, 0).ok, false);
  assert.equal(validateAdminAdjustment(0, 'valid reason').ok, false);
  assert.equal(validateAdminAdjustment(100, 'x').ok, false);
  assert.equal(validateAdminAdjustment(-100, 'goodwill adjustment').ok, true);
});

// Live-provider behaviours remain BLOCKED until a staging project + provider exist.
test.skip('live: sequential generation against a real video provider', { todo: 'BLOCKED — no provider configured' });
test.skip('live: server-side MP4 transcode (FFmpeg service)', { todo: 'BLOCKED — no transcoder configured' });
test.skip('live: cloud speech-to-text provider transcription', { todo: 'BLOCKED — browser SpeechRecognition path is implemented; server STT not configured' });

test('addClip appends/inserts a fresh pending 15s segment with a new idempotency key', () => {
  const p = createProject('Film', 60, '9:16');
  const appended = addClip(p.clips);
  assert.equal(appended.length, 5);
  assert.equal(appended[4].status, 'pending');
  assert.equal(appended[4].sourceDuration, 15);
  assert.equal(appended[4].label, 'Clip 5');
  assert.notEqual(appended[4].idempotencyKey, p.clips[0].idempotencyKey);
  const inserted = addClip(p.clips, 0);
  assert.equal(inserted.length, 5);
  assert.equal(inserted[1].status, 'pending');
  assert.equal(inserted[0].id, p.clips[0].id);
  assert.equal(inserted[2].id, p.clips[1].id);
});

test('shiftCuesForTrim moves in-clip cues with content and clamps at clip start', () => {
  const cues = [
    { id: 'a', start: 1, end: 2, text: 'before' },
    { id: 'b', start: 15.5, end: 17, text: 'inside' },
    { id: 'c', start: 16, end: 18, text: 'clamped' },
    { id: 'd', start: 31, end: 32, text: 'after' },
  ];
  const out = shiftCuesForTrim(cues, 15, 30, 2);
  assert.deepEqual(out[0], cues[0]);
  assert.equal(out[1].start, 15); // 15.5 - 2 = 13.5, clamped to the clip's timeline start
  assert.equal(out[1].end, 15.05);
  assert.equal(out[2].start, 15);
  assert.deepEqual(out[3], cues[3]);
  assert.deepEqual(shiftCuesForTrim(cues, 15, 30, 0), cues);
});

test('shiftCuesAfterDelete drops cues in the removed range and shifts later cues earlier', () => {
  const cues = [
    { id: 'a', start: 1, end: 2, text: 'keep' },
    { id: 'b', start: 16, end: 18, text: 'deleted range' },
    { id: 'c', start: 31, end: 33, text: 'shift me' },
  ];
  const out = shiftCuesAfterDelete(cues, 15, 30);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'a');
  assert.equal(out[1].id, 'c');
  assert.equal(out[1].start, 16);
  assert.equal(out[1].end, 18);
});
