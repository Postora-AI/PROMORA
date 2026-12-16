import test from "node:test";
import assert from "node:assert/strict";
import { buildComposition, validateRenderRequest } from "../composition.mjs";

const valid = {
  title: "PROMORA launch",
  aspectRatio: "9:16",
  scenes: [
    { visual: "A better way to plan", subtitle: "Create more", voiceover: "Welcome", durationSeconds: 5 },
    { visual: "Publish with confidence", subtitle: "Stay consistent", voiceover: "", durationSeconds: 4 }
  ]
};

test("validates and totals a bounded storyboard", () => {
  const result = validateRenderRequest(valid);
  assert.equal(result.totalSeconds, 9);
  assert.deepEqual(result.dimensions, [1080, 1920]);
});

test("escapes user-controlled text and emits only timed static clips", () => {
  const html = buildComposition({
    ...valid,
    title: '<script>alert("x")</script>',
    scenes: [{ ...valid.scenes[0], visual: '<img src=x onerror="alert(1)">' }]
  });
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x onerror=/);
  assert.doesNotMatch(html, /<script\b/i);
  assert.match(html, /data-composition-id="main"/);
  assert.match(html, /id="scene-1"/);
  assert.match(html, /data-composition-id="scene-1"/);
  assert.match(html, /class="clip scene scene-1"/);
  assert.doesNotMatch(html, /<section\b/i);
});

test("rejects unsupported aspect ratios and malformed scene durations", () => {
  assert.throws(() => validateRenderRequest({ ...valid, aspectRatio: "4:3" }), /invalid_aspect_ratio/);
  assert.throws(() => validateRenderRequest({
    ...valid, scenes: [{ ...valid.scenes[0], durationSeconds: 1 }]
  }), /invalid_scene_duration/);
});

test("rejects storyboard length beyond the 90 second free-render cap", () => {
  const scenes = Array.from({ length: 8 }, () => ({ ...valid.scenes[0], durationSeconds: 12 }));
  assert.throws(() => validateRenderRequest({ ...valid, scenes }), /duration_limit_exceeded/);
});

test("rejects extra-long user text and empty scene arrays", () => {
  assert.throws(() => validateRenderRequest({
    ...valid, scenes: [{ ...valid.scenes[0], visual: "x".repeat(281) }]
  }), /invalid_scene_text/);
  assert.throws(() => validateRenderRequest({ ...valid, scenes: [] }), /invalid_scenes/);
});
