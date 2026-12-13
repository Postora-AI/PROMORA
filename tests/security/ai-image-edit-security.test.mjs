import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateImageEditPayload } from "../../supabase/functions/ai-image-edit/ai-image-edit-security.mjs";

const base = {
  workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  source_media_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  prompt: "Remove the background and use a clean studio backdrop.",
  aspect_ratio: "1:1",
  privacy_acknowledged: true,
};

test("image edit payload requires valid workspace, request and source asset IDs", () => {
  assert.equal(validateImageEditPayload(base).ok, true);
  assert.equal(validateImageEditPayload({ ...base, source_media_id: "bad" }).reason, "invalid_source_media_id");
  assert.equal(validateImageEditPayload({ ...base, workspace_id: "bad" }).reason, "invalid_workspace_id");
  assert.equal(validateImageEditPayload({ ...base, request_id: "bad" }).reason, "invalid_request_id");
});

test("image edit payload requires explicit Gemini data-use acknowledgement", () => {
  assert.equal(validateImageEditPayload({ ...base, privacy_acknowledged: false }).reason, "privacy_acknowledgement_required");
  const { privacy_acknowledged, ...withoutConsent } = base;
  assert.equal(validateImageEditPayload(withoutConsent).reason, "privacy_acknowledgement_required");
});

test("image edit payload rejects unknown keys, oversized prompts and unsupported ratios", () => {
  assert.equal(validateImageEditPayload({ ...base, unexpected: true }).reason, "invalid_payload");
  assert.equal(validateImageEditPayload({ ...base, prompt: "short" }).reason, "invalid_prompt");
  assert.equal(validateImageEditPayload({ ...base, prompt: "x".repeat(4001) }).reason, "invalid_prompt");
  assert.equal(validateImageEditPayload({ ...base, aspect_ratio: "100:1" }).reason, "invalid_aspect_ratio");
});

test("image edit endpoint requires exact-true kill switches and checks auth/membership before provider secrets", () => {
  const source = readFileSync(new URL("../../supabase/functions/ai-image-edit/index.ts", import.meta.url), "utf8");
  assert.match(source, /PROMORA_AI_GENERATION_ENABLED.*!==.*"true"/);
  assert.match(source, /PROMORA_AI_IMAGE_GENERATION_ENABLED.*!==.*"true"/);
  assert.match(source, /validateImageEditPayload\(b\)/);
  assert.match(source, /checkWorkspaceFeatureEntitlement\(admin,a\.user\.id,w,"ai_image"\)/);
  assert.ok(source.indexOf("user.auth.getUser") < source.indexOf("if(!key||!gemini)"));
  assert.ok(source.indexOf("workspace_access_denied") < source.indexOf("if(!key||!gemini)"));
});
