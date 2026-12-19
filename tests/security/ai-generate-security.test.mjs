import test from "node:test";
import assert from "node:assert/strict";
import {
  extractInteractionText,
  isAllowedOrigin,
  resolveAllowedOrigins,
  validateGeneratePayload,
} from "../../supabase/functions/ai-generate/ai-generate-security.mjs";

const allowed = resolveAllowedOrigins(undefined, ["https://promora-preview.pages.dev"]);
const valid = {
  workspace_id: "123e4567-e89b-42d3-a456-426614174000",
  request_id: "123e4567-e89b-42d3-a456-426614174001",
  prompt: "Create a campaign for our new menu.",
  privacy_acknowledged: true,
};

test("Gemini text generation allows only the exact Worker and project Pages Preview origins", () => {
  assert.equal(isAllowedOrigin("https://promora-preview.jawadazimkhan.workers.dev", allowed), true);
  assert.equal(isAllowedOrigin("https://abc123.promora-preview.pages.dev", allowed), true);
  assert.equal(isAllowedOrigin("https://evil.workers.dev", allowed), false);
  assert.equal(isAllowedOrigin("https://evil.example.test", allowed), false);
});

test("Gemini text generation validates identifiers, prompt size, and explicit privacy acknowledgement", () => {
  assert.equal(validateGeneratePayload(valid).ok, true);
  assert.equal(validateGeneratePayload({ ...valid, workspace_id: "bad" }).reason, "invalid_workspace_id");
  assert.equal(validateGeneratePayload({ ...valid, request_id: "bad" }).reason, "invalid_request_id");
  assert.equal(validateGeneratePayload({ ...valid, privacy_acknowledged: false }).reason, "privacy_acknowledgement_required");
  assert.equal(validateGeneratePayload({ ...valid, privacy_acknowledged: undefined }).reason, "privacy_acknowledgement_required");
  assert.equal(validateGeneratePayload({ ...valid, prompt: "short" }).reason, "invalid_prompt");
  assert.equal(validateGeneratePayload({ ...valid, prompt: "x".repeat(6001) }).reason, "invalid_prompt");
  assert.equal(validateGeneratePayload({ ...valid, extra: true }).reason, "invalid_payload");
});

test("Gemini Interactions output extraction ignores non-model output steps", () => {
  assert.equal(extractInteractionText({ steps: [
    { type: "tool_call", content: [{ type: "text", text: "ignore" }] },
    { type: "model_output", content: [{ type: "text", text: "Hello " }, { type: "text", text: "PROMORA" }] },
  ] }), "Hello PROMORA");
  assert.equal(extractInteractionText({ steps: [] }), "");
});
