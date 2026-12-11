import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedOrigin, resolveAllowedOrigins, validateGeneratePayload } from "../../supabase/functions/ai-generate/ai-generate-security.mjs";
const allowed = resolveAllowedOrigins(undefined, ["https://promora-preview.pages.dev"]);
test("AI text generation allows the exact Cloudflare Worker Preview origin", () => {
  assert.equal(isAllowedOrigin("https://promora-preview.jawadazimkhan.workers.dev", allowed), true);
  assert.equal(isAllowedOrigin("https://evil.workers.dev", allowed), false);
});
test("AI text generation still restricts arbitrary origins and validates payload shape", () => {
  assert.equal(isAllowedOrigin("https://evil.example.test", allowed), false);
  assert.equal(validateGeneratePayload({ workspace_id: "123e4567-e89b-42d3-a456-426614174000", request_id: "123e4567-e89b-42d3-a456-426614174001", prompt: "Create a campaign" }).ok, true);
  assert.equal(validateGeneratePayload({ workspace_id: "bad", request_id: "123e4567-e89b-42d3-a456-426614174001", prompt: "Create a campaign" }).ok, false);
});
