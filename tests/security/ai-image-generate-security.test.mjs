import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAllowedImageOrigin, isValidImageBytes, resolveImageOrigins, validateImagePayload } from "../../supabase/functions/ai-image-generate/ai-image-security.mjs";

const base = {
  workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  prompt: "Create a premium product image for a coffee brand.",
  aspect_ratio: "4:3",
  privacy_acknowledged: true,
};

test("image endpoint accepts configured and exact Preview origins only", () => {
  const allowed = resolveImageOrigins("https://preview.example.test,http://localhost:5173");
  assert.equal(isAllowedImageOrigin("https://preview.example.test", allowed), true);
  assert.equal(isAllowedImageOrigin("https://abc123.promora-preview.pages.dev", allowed), true);
  assert.equal(isAllowedImageOrigin("https://promora-preview.pages.dev.attacker.test", allowed), false);
  assert.equal(isAllowedImageOrigin("null", allowed), false);
});

test("image request validates UUIDs, prompt size and supported aspect ratios", () => {
  assert.equal(validateImagePayload(base).ok, true);
  assert.equal(validateImagePayload({ ...base, request_id: "bad" }).reason, "invalid_request_id");
  assert.equal(validateImagePayload({ ...base, prompt: "tiny" }).reason, "invalid_prompt");
  assert.equal(validateImagePayload({ ...base, prompt: "x".repeat(4001) }).reason, "invalid_prompt");
  assert.equal(validateImagePayload({ ...base, aspect_ratio: "100:1" }).reason, "invalid_aspect_ratio");
  assert.equal(validateImagePayload({ ...base, extra: true }).reason, "invalid_payload");
});

test("image signature checks reject spoofed or unsupported bytes", () => {
  assert.equal(isValidImageBytes(new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), "image/png"), true);
  assert.equal(isValidImageBytes(new Uint8Array([0xff,0xd8,0xff]), "image/jpeg"), true);
  assert.equal(isValidImageBytes(new TextEncoder().encode("<html>"), "image/png"), false);
  assert.equal(isValidImageBytes(new Uint8Array([1,2,3]), "image/gif"), false);
});

test("image generation requires privacy acknowledgement", () => {
  assert.equal(validateImagePayload(base).ok, true);
  assert.equal(validateImagePayload({ ...base, privacy_acknowledged: false }).reason, "privacy_acknowledgement_required");
  const { privacy_acknowledged, ...withoutAck } = base;
  assert.equal(validateImagePayload(withoutAck).reason, "privacy_acknowledgement_required");
});
test("image function requires exact-true master and image gates and checks auth before provider config", () => {
  const source = readFileSync(new URL("../../supabase/functions/ai-image-generate/index.ts", import.meta.url), "utf8");
  assert.match(source, /PROMORA_AI_GENERATION_ENABLED.*!==.*true/);
  assert.match(source, /PROMORA_AI_IMAGE_GENERATION_ENABLED.*!==.*true/);
  assert.ok(source.indexOf("userClient.auth.getUser") < source.indexOf("if (!serviceKey || !apiKey)"));
  assert.ok(source.indexOf("if (membershipError || !membership)") < source.indexOf("if (!serviceKey || !apiKey)"));
});
