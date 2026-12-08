import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildSrtDocument, buildSubtitleCues, formatSrtTimestamp, removeClipAt, reorderClipSlots } from "../../src/lib/video-editor-timeline.ts";

const image = await readFile(new URL("../../supabase/functions/ai-image-generate/index.ts", import.meta.url), "utf8");
const video = await readFile(new URL("../../supabase/functions/ai-video-generate/index.ts", import.meta.url), "utf8");
const textGeneration = await readFile(new URL("../../supabase/functions/ai-generate/index.ts", import.meta.url), "utf8");
const studios = await readFile(new URL("../../src/pages/Studios.tsx", import.meta.url), "utf8");

for (const [kind, source] of [["image", image], ["video", video]]) {
  test(`${kind} generation persists validated output in private workspace storage`, () => {
    assert.match(source, /storage\.from\("workspace-media"\)\.upload\(/);
    assert.match(source, /from\("media_assets"\)\.insert\(/);
    assert.match(source, /from\("media_asset_inspections"\)\.insert\(/);
    assert.match(source, /validation_status:\s*"validated"/);
    assert.match(source, /createSignedUrl\(storageKey,\s*3600\)/);
    assert.match(source, /media_id:\s*mediaId/);
    assert.match(source, /storage_key:\s*storageKey/);
    assert.match(source, /persistence:\s*"supabase_storage"/);
    // The response_format object contains a JavaScript template literal
    // (`${durationSeconds}s`), so a [^}] character class stops too early.
    if (kind === "video") assert.match(source, /response_format:\s*\{[\s\S]*?delivery:\s*"inline"/);
  });

  test(`${kind} persistence failure removes partial objects and refunds credits`, () => {
    assert.match(source, /storage\.from\("workspace-media"\)\.remove\(\[uploadedStorageKey\]\)/);
    assert.match(source, /from\("media_asset_inspections"\)\.delete\(/);
    assert.match(source, /from\("media_assets"\)\.delete\(/);
    assert.match(source, /rpc\("refund_workspace_ai_credits"/);
    assert.doesNotMatch(source, /persistence:\s*"temporary_response_only"/);
  });
}

test("Studios consumes the server-persisted media result without uploading a duplicate", () => {
  assert.doesNotMatch(studios, /persistGeneratedMedia/);
  assert.match(studios, /data\?\.media_id/);
  assert.match(studios, /data\?\.signed_url/);
  assert.match(studios, /data\?\.persistence !== 'supabase_storage'/);
});

const unlimitedRefundMigration = await readFile(new URL("../../supabase/migrations/20261208000100_unlimited_credit_generation_refund_noop.sql", import.meta.url), "utf8");

test("unlimited-credit generation failures use a no-op refund instead of a false refund error", () => {
  assert.match(unlimitedRefundMigration, /debit_delta\s*=\s*0[\s\S]*?debit_reason\s+like\s+'unlimited_usage:%'/i);
  assert.match(unlimitedRefundMigration, /return\s+query\s+select\s+p_debit_transaction_id\s*,\s*debit_balance/i);
  assert.match(unlimitedRefundMigration, /if\s+debit_delta\s*>=\s*0\s+then[\s\S]*?refundable_debit_not_found/i);
});


test("video generation persists only a completed Gemini interaction", () => {
  assert.match(video, /if\s*\(data\.status\s*!==\s*"completed"\)\s*throw\s+new\s+Error\("provider_incomplete"\)/);
  assert.match(video, /step\.type\s*===\s*"model_output"/);
});

test("text generation requires the live Gemini provider and rejects incomplete or empty output", () => {
  assert.match(textGeneration, /Deno\.env\.get\("GEMINI_API_KEY"\)/);
  assert.match(textGeneration, /generativelanguage\.googleapis\.com\/v1beta\/interactions/);
  assert.match(textGeneration, /providerData\.status\s*!==\s*"completed"/);
  assert.match(textGeneration, /if\s*\(!generatedText\)\s*throw\s+new\s+Error\("provider_empty_output"\)/);
  assert.match(textGeneration, /generation_failed_credit_refunded/);
});


const videoEditor = await readFile(new URL("../../src/pages/VideoEditor.tsx", import.meta.url), "utf8");
const videoTimeline = await readFile(new URL("../../src/lib/video-editor-timeline.ts", import.meta.url), "utf8");

test("long-video export registers media events before loading and cleans up capture resources", () => {
  const metadataListener = videoEditor.indexOf("video.addEventListener('loadedmetadata'");
  const loadCall = videoEditor.indexOf("video.load();", metadataListener);
  const endedListener = videoEditor.indexOf("video.addEventListener('ended'");
  const playCall = videoEditor.indexOf("await video.play();", endedListener);
  assert.ok(metadataListener >= 0 && loadCall > metadataListener, "metadata listener must be registered before load()");
  assert.ok(endedListener >= 0 && playCall > endedListener, "ended listener must be registered before play()");
  assert.match(videoEditor, /audioSourceRef\.current\s*\?\?\s*audioContext\.createMediaElementSource\(video\)/);
  assert.match(videoEditor, /canvasStream\?\.getTracks\(\)\.forEach\(track\s*=>\s*track\.stop\(\)\)/);
  assert.match(videoEditor, /if\s*\(recorder\s*&&\s*recorder\.state\s*!==\s*'inactive'\)\s*recorder\.stop\(\)/);
  assert.match(videoEditor, /disconnect\(audioDestination\)/);
  assert.match(videoEditor, /catch\s*\(error\)\s*\{\s*cleanupPlaybackListeners\(\);\s*throw\s+error;\s*\}/);
});


test("long-video export restores the timeline-selected preview after rendering", () => {
  assert.match(videoEditor, /const selectedPreviewUrl = clips\[active\]\?\.url/);
  assert.match(videoEditor, /if\s*\(selectedPreviewUrl\s*&&\s*video\.src\s*!==\s*selectedPreviewUrl\)[\s\S]*?video\.src\s*=\s*selectedPreviewUrl;[\s\S]*?video\.load\(\)/);
});


test("long-video captions support editable per-clip timing and export only inside the cue window", () => {
  assert.match(videoEditor, /captionStartSeconds:\s*number/);
  assert.match(videoEditor, /captionEndSeconds:\s*number/);
  assert.match(videoEditor, /captionStartSeconds:\s*0,\s*captionEndSeconds:\s*15/);
  assert.match(videoEditor, /video\.currentTime\s*>=\s*exportClip\.captionStartSeconds/);
  assert.match(videoEditor, /video\.currentTime\s*<=\s*exportClip\.captionEndSeconds/);
  assert.match(videoEditor, /Caption starts \(seconds\)/);
  assert.match(videoEditor, /Caption ends \(seconds\)/);
  assert.match(videoEditor, /AI drafts still need manual timing/);
});


test("image-to-image editing sends the authorized private source image to Gemini", () => {
  assert.match(image, /source_media_id/);
  assert.match(image, /\.eq\("workspace_id", workspaceId\)\.eq\("kind", "image"\)/);
  assert.match(image, /storage\.from\("workspace-media"\)\.download\(source\.storage_key\)/);
  assert.match(image, /referencePart\s*=\s*\{\s*inlineData:\s*\{\s*mimeType:\s*sourceMime,\s*data:\s*btoa\(binary\)/);
  assert.match(image, /contents:\s*\[\{\s*role:\s*"user",\s*parts:\s*\[[\s\S]*?\.\.\.\(referencePart\s*\?\s*\[referencePart\]\s*:\s*\[\]\)/);
  assert.match(image, /Edit the supplied reference image according to this instruction/);
});



test("long-video editor can remove a selected clip and continue generation to fill the missing duration", () => {
  assert.match(videoEditor, /const removeSelectedClip = \(\) => \{/);
  assert.ok(videoEditor.includes("removeClipAt(clips, active)"));
  assert.deepEqual(removeClipAt([{ id: "first", slot: 0 }, { id: "removed", slot: 1 }, { id: "last", slot: 2 }], 1).clips, [{ id: "first", slot: 0 }, { id: "last", slot: 2 }]);
  assert.match(videoEditor, /Generate again to fill the missing 15 seconds/);
  assert.match(videoEditor, /disabled=\{busy \|\| clips\.length >= clipCount\}/);
  assert.match(videoEditor, /Remove clip/);
});

test("long-video editor can reorder stored clips without changing the selected clip identity", () => {
  assert.ok(videoEditor.includes("const moveSelectedClip = (direction: -1 | 1) =>"));
  assert.ok(videoEditor.includes("reorderClipSlots(items, active, target)"));
  assert.ok(videoEditor.includes("setActive(target)"));
  assert.ok(videoEditor.includes("Move earlier"));
  assert.ok(videoEditor.includes("Move later"));
  assert.deepEqual(reorderClipSlots([{ id: "a", slot: 0 }, { id: "b", slot: 1 }], 0, 1).map(clip => clip.id), ["b", "a"]);
});

test("long-video editor exports caption cues as synchronized SRT subtitles", () => {
  assert.ok(videoEditor.includes("const cues = buildSubtitleCues(clips)"));
  assert.ok(videoEditor.includes("buildSrtDocument(cues)"));
  assert.equal(formatSrtTimestamp(31), "00:00:31,000");
  assert.equal(
    buildSrtDocument([{ start: 31, end: 32, text: "Later" }]),
    "1\\r\\n00:00:31,000 --> 00:00:32,000\\r\\nLater\\r\\n",
  );
  assert.ok(videoEditor.includes("promora-subtitles.srt"));
  assert.ok(videoEditor.includes("Export subtitles (.srt)"));
  const cues = buildSubtitleCues([{ slot: 2, caption: "Later", captionStartSeconds: 1, captionEndSeconds: 2 }]);
  assert.deepEqual(cues, [{ start: 31, end: 32, text: "Later" }]);
  assert.equal(buildSrtDocument(cues), "1\\r\\n00:00:31,000 --> 00:00:32,000\\r\\nLater\\r\\n");
});
